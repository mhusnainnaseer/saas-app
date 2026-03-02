-- 00007_message_moderation.sql
-- Handles secure message editing and soft deletion.
-- Since RLS policies evaluating time windows and joins can risk recursion, 
-- RPCs are the most secure way for the MVR to ensure a user only edits their own messages within 15 minutes,
-- and admins can moderate any message.

-- 1. Edit Message functionality
CREATE OR REPLACE FUNCTION edit_message(
    p_message_id uuid,
    p_content text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_message record;
    v_edit_window int;
BEGIN
    -- Get the message details
    SELECT * INTO v_message FROM messages WHERE id = p_message_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Message not found.';
    END IF;

    -- Security Check 1: Is the caller the sender?
    IF v_message.sender_id != auth.uid() THEN
        RAISE EXCEPTION 'Unauthorized: Only the sender can edit this message.';
    END IF;

    -- Security Check 2: Has it been soft-deleted?
    IF v_message.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot edit a deleted message.';
    END IF;

    -- Security Check 3: Is it within the 15-minute window?
    -- First get the org setting
    SELECT message_edit_window INTO v_edit_window FROM org_settings WHERE org_id = v_message.org_id;
    
    -- Default to 900 seconds (15 mins) if not found
    IF v_edit_window IS NULL THEN
        v_edit_window := 900;
    END IF;

    IF (EXTRACT(EPOCH FROM (now() - v_message.created_at)) > v_edit_window) THEN
        RAISE EXCEPTION 'Message is past the editing time window.';
    END IF;

    -- Perform the update
    UPDATE messages 
    SET content = p_content, 
        edited_at = now() 
    WHERE id = p_message_id;

    RETURN true;
END;
$$;

-- 2. Delete/Moderate Message functionality
CREATE OR REPLACE FUNCTION delete_message(
    p_message_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_message record;
    v_user_role text;
BEGIN
    SELECT * INTO v_message FROM messages WHERE id = p_message_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Message not found.';
    END IF;

    -- Who is trying to delete this?
    -- The sender can delete their own message.
    -- An Admin/Owner can delete anyone's message.
    IF v_message.sender_id != auth.uid() THEN
        -- Check if caller is admin/owner in this org
        SELECT role INTO v_user_role 
        FROM org_memberships 
        WHERE org_id = v_message.org_id AND user_id = auth.uid();

        IF v_user_role NOT IN ('owner', 'admin', 'super_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Only the sender or an admin can delete this message.';
        END IF;
    END IF;

    -- Soft delete
    UPDATE messages 
    SET deleted_at = now(),
        deleted_by = auth.uid()
    WHERE id = p_message_id;

    RETURN true;
END;
$$;
