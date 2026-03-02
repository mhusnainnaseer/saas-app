import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { OrgMembership, TeamMembership } from '../types';

interface AppContextType {
    activeOrgId: string | null;
    setActiveOrgId: (id: string | null) => void;
    activeTeamId: string | null;
    setActiveTeamId: (id: string | null) => void;
    memberships: OrgMembership[];
    teamMemberships: TeamMembership[];
    activeRole: string | null;
    isLoadingData: boolean;
    refreshMemberships: () => Promise<void>;
}

const AppContext = createContext<AppContextType>({
    activeOrgId: null,
    setActiveOrgId: () => { },
    activeTeamId: null,
    setActiveTeamId: () => { },
    memberships: [],
    teamMemberships: [],
    activeRole: null,
    isLoadingData: true,
    refreshMemberships: async () => { },
});

export const AppProvider = ({ children }: { children: React.ReactNode }) => {
    const { user } = useAuth();
    const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
    const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
    const [memberships, setMemberships] = useState<OrgMembership[]>([]);
    const [teamMemberships, setTeamMemberships] = useState<TeamMembership[]>([]);
    const [activeRole, setActiveRole] = useState<string | null>(null);
    const [isLoadingData, setIsLoadingData] = useState(true);

    const fetchMemberships = async () => {
        if (!user) return;

        setIsLoadingData(true);
        // Fetch org memberships
        const { data: orgData, error: orgErr } = await supabase
            .from('org_memberships')
            .select('*, organizations(*)')
            .eq('user_id', user.id);

        // Fetch team memberships
        const { data: teamData, error: teamErr } = await supabase
            .from('team_memberships')
            .select('*, teams(*)')
            .eq('user_id', user.id);

        if (!orgErr && orgData) {
            setMemberships(orgData);
            if (orgData.length > 0 && !activeOrgId) {
                setActiveOrgId(orgData[0].org_id); // Auto-select first org
            }
        }

        if (!teamErr && teamData) {
            setTeamMemberships(teamData);
        }

        setIsLoadingData(false);
    };

    useEffect(() => {
        if (user) {
            fetchMemberships();
        } else {
            setMemberships([]);
            setTeamMemberships([]);
            setActiveOrgId(null);
            setActiveTeamId(null);
            setActiveRole(null);
        }
    }, [user]);

    // Single unified effect: whenever org, team selection, or memberships change,
    // recalculate the active team and role together to avoid race conditions.
    useEffect(() => {
        if (!activeOrgId) {
            setActiveRole(null);
            return;
        }

        const teamsInOrg = teamMemberships.filter(m => m.teams?.org_id === activeOrgId);

        // If the current activeTeamId is invalid for this org, auto-select the first one
        const validTeam = activeTeamId ? teamsInOrg.find(m => m.team_id === activeTeamId) : null;

        if (!validTeam && teamsInOrg.length > 0) {
            // Auto-select first team — this will re-trigger the effect with valid team
            setActiveTeamId(teamsInOrg[0].team_id);
            return;
        }

        if (validTeam) {
            // Use the role from the active team membership
            setActiveRole(validTeam.role);
        } else {
            // No teams in org at all — fall back to org role
            const orgMs = memberships.find(m => m.org_id === activeOrgId);
            setActiveRole(orgMs?.role ?? null);
        }
    }, [activeOrgId, activeTeamId, memberships, teamMemberships]);

    return (
        <AppContext.Provider value={{
            activeOrgId,
            setActiveOrgId,
            activeTeamId,
            setActiveTeamId,
            memberships,
            teamMemberships,
            activeRole,
            isLoadingData,
            refreshMemberships: fetchMemberships
        }}>
            {children}
        </AppContext.Provider>
    );
};

export const useAppContext = () => useContext(AppContext);
