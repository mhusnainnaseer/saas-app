-- 00005_reset_policies.sql
-- Drop all existing policies on problematic tables to clear any recursive loops

DO $$ 
DECLARE
  pol record;
BEGIN
  -- clear threads
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'threads' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON threads', pol.policyname);
  END LOOP;
  -- clear thread_participants
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'thread_participants' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON thread_participants', pol.policyname);
  END LOOP;
  -- clear messages
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'messages' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON messages', pol.policyname);
  END LOOP;
  -- clear teams
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'teams' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON teams', pol.policyname);
  END LOOP;
  -- clear team_memberships
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'team_memberships' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON team_memberships', pol.policyname);
  END LOOP;
END; $$;


-- RECREATE CLEAN POLICIES

-- TEAMS
CREATE POLICY "Select teams" ON teams FOR SELECT USING ( org_id IN (SELECT get_my_orgs()) );
CREATE POLICY "Insert teams" ON teams FOR INSERT WITH CHECK ( org_id IN (SELECT get_my_orgs()) AND created_by = auth.uid() );

-- TEAM MEMBERSHIPS
CREATE POLICY "Select team_memberships" ON team_memberships 
  FOR SELECT USING ( team_id IN (SELECT id FROM teams WHERE org_id IN (SELECT get_my_orgs())) );
CREATE POLICY "Insert team_memberships" ON team_memberships 
  FOR INSERT WITH CHECK ( team_id IN (SELECT id FROM teams WHERE org_id IN (SELECT get_my_orgs())) );

-- THREADS
CREATE POLICY "Select threads" ON threads FOR SELECT USING ( org_id IN (SELECT get_my_orgs()) );
CREATE POLICY "Insert threads" ON threads FOR INSERT WITH CHECK ( org_id IN (SELECT get_my_orgs()) AND created_by = auth.uid() );

-- THREAD PARTICIPANTS
CREATE POLICY "Select thread_participants" ON thread_participants 
  FOR SELECT USING ( thread_id IN (SELECT id FROM threads WHERE org_id IN (SELECT get_my_orgs())) );
CREATE POLICY "Insert thread_participants" ON thread_participants 
  FOR INSERT WITH CHECK ( thread_id IN (SELECT id FROM threads WHERE org_id IN (SELECT get_my_orgs())) );

-- MESSAGES
CREATE POLICY "Select messages" ON messages FOR SELECT USING ( org_id IN (SELECT get_my_orgs()) );
CREATE POLICY "Insert messages" ON messages FOR INSERT WITH CHECK ( org_id IN (SELECT get_my_orgs()) AND sender_id = auth.uid() );
