-- 00008_notifications_trigger.sql
-- Creates an automatic trigger to generate in-app notifications for thread participants 
-- when a new message is sent.

-- 1. Create the function that will be called by the trigger
CREATE OR REPLACE FUNCTION handle_new_message_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Insert a notification for every participant in the thread, except the sender
    INSERT INTO notifications (user_id, org_id, type, reference_id)
    SELECT tp.user_id, NEW.org_id, 'message', NEW.id
    FROM thread_participants tp
    WHERE tp.thread_id = NEW.thread_id
      AND tp.user_id != NEW.sender_id;
      
    RETURN NEW;
END;
$$;

-- 2. Create the trigger on the messages table
DROP TRIGGER IF EXISTS on_message_created ON messages;
CREATE TRIGGER on_message_created
    AFTER INSERT ON messages
    FOR EACH ROW
    EXECUTE FUNCTION handle_new_message_notification();

-- 3. In MVR, we need a secure RPC for users to mark their own notifications as read
CREATE OR REPLACE FUNCTION mark_notifications_read(
    p_org_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE notifications
    SET read_at = now()
    WHERE user_id = auth.uid()
      AND org_id = p_org_id
      AND read_at IS NULL;
      
    RETURN true;
END;
$$;

-- 4. Reset notifications RLS to be extremely simple to prevent any recursion issues 
-- (Users can only select their own notifications)
DROP POLICY IF EXISTS "Select notifications" ON notifications;
CREATE POLICY "Select notifications" ON notifications 
    FOR SELECT USING ( user_id = auth.uid() );
