-- 00011_team_invitations.sql
-- Allow inviting any user directly to a team by email.
-- If they do not exist, they are created as a stub and linked to the org with a 'user' role.

CREATE OR REPLACE FUNCTION mvr_invite_to_team(
  p_org_id uuid,
  p_team_id uuid,
  p_email text,
  p_team_role text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_is_authorized boolean;
  v_org_role text;
BEGIN
  -- 1. Security Check: Caller must be an Org Admin/Owner or Team Admin for this team
  SELECT role INTO v_org_role
  FROM org_memberships
  WHERE org_id = p_org_id AND user_id = auth.uid();

  IF v_org_role IN ('owner', 'admin', 'super_admin') THEN
    v_is_authorized := true;
  ELSE
    v_is_authorized := is_team_admin(p_team_id);
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Not authorized to invite users to this team.';
  END IF;

  -- 2. Validate Role
  IF p_team_role NOT IN ('super_admin', 'owner', 'admin', 'staff_internal', 'staff_external', 'vendor', 'user') THEN
    RAISE EXCEPTION 'Invalid team role specified.';
  END IF;

  -- 3. Does the user already exist in the system?
  SELECT id INTO v_user_id FROM users WHERE email = p_email;

  -- 4. Create stub user if they don't exist
  IF v_user_id IS NULL THEN
    v_user_id := gen_random_uuid();
    INSERT INTO users (id, email, display_name) 
    VALUES (v_user_id, p_email, 'Pending Invite')
    ON CONFLICT (email) DO NOTHING;
  END IF;

  -- 5. Ensure they have access to the organization with a base 'user' role
  -- If they are already in the org, do nothing (keep their existing org role)
  INSERT INTO org_memberships (user_id, org_id, role, status, invited_by)
  VALUES (v_user_id, p_org_id, 'user', 'active', auth.uid())
  ON CONFLICT (user_id, org_id) DO NOTHING;

  -- 6. Add or update them in the team
  INSERT INTO team_memberships (team_id, user_id, role, added_by)
  VALUES (p_team_id, v_user_id, p_team_role, auth.uid())
  ON CONFLICT (team_id, user_id) 
  DO UPDATE SET role = EXCLUDED.role;

  RETURN true;
END;
$$;
