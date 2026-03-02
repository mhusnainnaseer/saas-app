-- Additional Missing RLS Policies 

-- 1. Fix: Allow users to view teams they created (just in case they aren't fully joined yet)
CREATE POLICY "Users can always view teams they created" ON teams
  FOR SELECT USING ( created_by = auth.uid() );

-- 2. Fix: Allow full access to team_memberships for org members (simplifies MVR logic)
DROP POLICY IF EXISTS "Users can view team memberships in their orgs" ON team_memberships;
CREATE POLICY "Users can view team memberships in their orgs" ON team_memberships
  FOR SELECT USING ( 
    team_id IN (SELECT id FROM teams WHERE org_id IN (SELECT get_my_orgs())) 
  );

-- 3. Fix: Threads currently only check `thread_participants`, but when creating a team we create a thread.
-- Allow org members to view threads that belong to their teams or orgs depending on privacy later.
-- For MVR: Let users view all threads in their orgs.
DROP POLICY IF EXISTS "Users view their threads." ON threads;
CREATE POLICY "Users view threads in their orgs" ON threads
  FOR SELECT USING ( org_id IN (SELECT get_my_orgs()) );

-- 4. Fix: Users must be able to add the creator as a participant to the thread
CREATE POLICY "Users can add participants to org threads" ON thread_participants
  FOR INSERT WITH CHECK (
    thread_id IN (SELECT id FROM threads WHERE org_id IN (SELECT get_my_orgs()))
  );

-- 5. Helper function for Teams creation from React to avoid complex RLS chains and client-side multi-inserts
-- This guarantees the Team, Team Membership, default Thread, and Thread Participant are created atomically.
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
  
  -- Insert the Team Membership
  INSERT INTO team_memberships (team_id, user_id, added_by)
  VALUES (new_team_id, p_user_id, p_user_id);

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
