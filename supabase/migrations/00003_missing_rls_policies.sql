-- Missing RLS Policies for Core Entities

-- TEAMS
CREATE POLICY "Users can view teams in their orgs" ON teams
  FOR SELECT USING ( org_id IN (SELECT get_my_orgs()) );

CREATE POLICY "Users can create teams in their orgs" ON teams
  FOR INSERT WITH CHECK ( 
    org_id IN (SELECT get_my_orgs()) 
    AND created_by = auth.uid() 
  );

-- TEAM MEMBERSHIPS
CREATE POLICY "Users can view team memberships in their orgs" ON team_memberships
  FOR SELECT USING ( 
    team_id IN (SELECT id FROM teams WHERE org_id IN (SELECT get_my_orgs())) 
  );

CREATE POLICY "Users can insert team memberships in their orgs" ON team_memberships
  FOR INSERT WITH CHECK ( 
    team_id IN (SELECT id FROM teams WHERE org_id IN (SELECT get_my_orgs())) 
  );

-- THREADS
CREATE POLICY "Users can create threads in their orgs" ON threads
  FOR INSERT WITH CHECK ( 
    org_id IN (SELECT get_my_orgs()) 
    AND created_by = auth.uid() 
  );

-- THREAD PARTICIPANTS
CREATE POLICY "Users can view thread participants in their orgs" ON thread_participants
  FOR SELECT USING ( 
    thread_id IN (SELECT id FROM threads WHERE org_id IN (SELECT get_my_orgs())) 
  );

CREATE POLICY "Users can insert thread participants in their orgs" ON thread_participants
  FOR INSERT WITH CHECK ( 
    thread_id IN (SELECT id FROM threads WHERE org_id IN (SELECT get_my_orgs())) 
  );

-- ORG SETTINGS
CREATE POLICY "Users can view org settings in their orgs" ON org_settings
  FOR SELECT USING ( org_id IN (SELECT get_my_orgs()) );

-- NOTIFICATIONS
CREATE POLICY "Users can view their own notifications" ON notifications
  FOR SELECT USING ( user_id = auth.uid() );
