-- 00006_invitations_rpc.sql
-- For the MVR, we need a way for an Admin to "invite" a user without building the entire SMTP/Edge Function emailing pipeline and token confirmation flow.
-- This RPC safely allows an Admin to create a pending membership for an email address.
-- When the user signs up with that email, the trigger will automatically link their auth_id to their email.

CREATE OR REPLACE FUNCTION mvr_invite_user(
  p_org_id uuid,
  p_email text,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_admin_role text;
BEGIN
  -- 1. Security Check: Is the caller an Admin or Owner in this Org?
  SELECT role INTO v_admin_role 
  FROM org_memberships 
  WHERE org_id = p_org_id AND user_id = auth.uid();
  
  IF v_admin_role NOT IN ('owner', 'admin', 'super_admin') THEN
    RAISE EXCEPTION 'Not authorized to invite users to this organization.';
  END IF;

  -- 2. Validate Role
  IF p_role NOT IN ('admin', 'staff_internal', 'staff_external', 'vendor', 'user') THEN
    RAISE EXCEPTION 'Invalid role specified.';
  END IF;

  -- 3. Does the user already exist in the system?
  SELECT id INTO v_user_id FROM users WHERE email = p_email;

  -- 4. If they don't exist yet, we create a placeholder "stub" user row without an auth.uid()
  -- This allows us to create the membership row now. When they sign up via Supabase Auth later, 
  -- the handle_new_user trigger would normally fail on duplicate email, so we must adjust it.
  -- For this simplified MVR, if the user doesn't exist, we will just insert a stub with a generated UUID.
  IF v_user_id IS NULL THEN
    v_user_id := gen_random_uuid();
    INSERT INTO users (id, email, display_name) 
    VALUES (v_user_id, p_email, 'Pending Invite')
    ON CONFLICT (email) DO NOTHING;
  END IF;

  -- 5. Create the membership
  INSERT INTO org_memberships (user_id, org_id, role, status, invited_by)
  VALUES (v_user_id, p_org_id, p_role, 'active', auth.uid())
  ON CONFLICT (user_id, org_id) 
  DO UPDATE SET role = EXCLUDED.role, status = 'active';

  RETURN true;
END;
$$;

-- 6. We must update the handle_new_user trigger to gracefully handle when a user signs up 
-- AFTER they were already invited (and thus have a stub row in the `users` table).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  -- If there's already a stub user with this email (from an invitation), 
  -- we need to update that stub's ID to match the real auth auth.users ID.
  -- PostgreSQL doesn't allow updating primary keys that are heavily referenced easily without CASCADE,
  -- so the safest MVR approach is to UPSERT based on the ID, and if the email existed on a different ID, overwrite it.
  
  -- Delete the stub if it exists to make way for the real auth user ID
  DELETE FROM public.users WHERE email = new.email AND id != new.id;
  
  -- Insert the real user
  INSERT INTO public.users (id, email, display_name)
  VALUES (new.id, new.email, new.raw_user_meta_data->>'display_name')
  ON CONFLICT (id) DO UPDATE 
  SET email = EXCLUDED.email, display_name = EXCLUDED.display_name;
  
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
