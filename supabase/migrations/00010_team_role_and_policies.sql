-- 00010_team_role_and_policies.sql
-- Add role to team_memberships
ALTER TABLE team_memberships ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'user';

-- Drop the old implicit or explicit constraint if it exists
ALTER TABLE team_memberships DROP CONSTRAINT IF EXISTS team_memberships_role_check;

-- Add the new constraint
ALTER TABLE team_memberships ADD CONSTRAINT team_memberships_role_check 
  CHECK (role IN ('super_admin', 'owner', 'admin', 'staff_internal', 'staff_external', 'vendor', 'user'));

-- Drop existing policies
DROP POLICY IF EXISTS "Insert team_memberships" ON team_memberships;
DROP POLICY IF EXISTS "Admins can remove users from teams in their orgs" ON team_memberships;
DROP POLICY IF EXISTS "Admins can remove users from teams in their org" ON team_memberships;
DROP POLICY IF EXISTS "Users can delete their own team memberships" ON team_memberships;
DROP POLICY IF EXISTS "Delete team_memberships" ON team_memberships;
DROP POLICY IF EXISTS "Update team_memberships" ON team_memberships;

-- 1) Any user can delete their own membership (leave team)
CREATE POLICY "Users can delete their own team memberships" ON team_memberships
  FOR DELETE USING ( auth.uid() = user_id );

-- Helper function to check if a user is a team admin without triggering RLS recursion
CREATE OR REPLACE FUNCTION is_team_admin(p_team_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM team_memberships 
    WHERE team_id = p_team_id 
    AND user_id = auth.uid() 
    AND role = 'admin'
  );
END;
$$;

-- 2) INSERT: Can add if Org Admin/Owner OR if Team Creator OR if Team Admin
CREATE POLICY "Insert team_memberships" ON team_memberships
  FOR INSERT WITH CHECK (
    -- Org Admin/Owner
    team_id IN (
      SELECT t.id FROM teams t
      JOIN org_memberships om ON om.org_id = t.org_id
      WHERE om.user_id = auth.uid() AND om.role IN ('super_admin', 'owner', 'admin')
    )
    OR 
    -- Team Creator
    team_id IN (
      SELECT id FROM teams WHERE created_by = auth.uid()
    )
    OR
    -- Team Admin
    is_team_admin(team_id)
  );

-- 3) DELETE: Can remove if Org Admin/Owner OR if Team Creator OR if Team Admin
CREATE POLICY "Delete team_memberships" ON team_memberships
  FOR DELETE USING (
    auth.uid() = user_id -- user leaving
    OR
    -- Org Admin/Owner
    team_id IN (
      SELECT t.id FROM teams t
      JOIN org_memberships om ON om.org_id = t.org_id
      WHERE om.user_id = auth.uid() AND om.role IN ('super_admin', 'owner', 'admin')
    )
    OR 
    -- Team Creator
    team_id IN (
      SELECT id FROM teams WHERE created_by = auth.uid()
    )
    OR
    -- Team Admin
    is_team_admin(team_id)
  );

-- 4) UPDATE: Can update if Org Admin/Owner OR if Team Creator OR if Team Admin
CREATE POLICY "Update team_memberships" ON team_memberships
  FOR UPDATE USING (
    -- Org Admin/Owner
    team_id IN (
      SELECT t.id FROM teams t
      JOIN org_memberships om ON om.org_id = t.org_id
      WHERE om.user_id = auth.uid() AND om.role IN ('super_admin', 'owner', 'admin')
    )
    OR 
    -- Team Creator
    team_id IN (
      SELECT id FROM teams WHERE created_by = auth.uid()
    )
    OR
    -- Team Admin
    is_team_admin(team_id)
  );

-- Update create_team_with_thread RPC to make the creator an admin
CREATE OR REPLACE FUNCTION create_team_with_thread(
  p_org_id uuid,
  p_name text,
  p_user_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_team_id uuid;
  new_thread_id uuid;
BEGIN
  -- Insert the new Team
  INSERT INTO teams (org_id, name, created_by)
  VALUES (p_org_id, p_name, p_user_id)
  RETURNING id INTO new_team_id;
  
  -- Insert the Team Membership (with admin role)
  INSERT INTO team_memberships (team_id, user_id, added_by, role)
  VALUES (new_team_id, p_user_id, p_user_id, 'admin');

  -- Insert the Default Thread
  INSERT INTO threads (org_id, team_id, created_by, title)
  VALUES (p_org_id, new_team_id, p_user_id, 'General - ' || p_name)
  RETURNING id INTO new_thread_id;

  -- Insert the Thread Participant
  INSERT INTO thread_participants (thread_id, user_id, access_type)
  VALUES (new_thread_id, p_user_id, 'member');

  RETURN new_team_id;
END;
$$;
