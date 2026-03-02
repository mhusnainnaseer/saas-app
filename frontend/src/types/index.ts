export type Organization = {
    id: string;
    name: string;
    status: 'active' | 'suspended' | 'deactivated';
};

export type OrgMembership = {
    id: string;
    user_id: string;
    org_id: string;
    role: 'super_admin' | 'owner' | 'admin' | 'staff_internal' | 'staff_external' | 'vendor' | 'user';
    organizations?: Organization;
};

export type Team = {
    id: string;
    org_id: string;
    name: string;
    created_by?: string;
};

export type TeamMembership = {
    id: string;
    team_id: string;
    user_id: string;
    role: string;
    teams?: Team;
};

export type Thread = {
    id: string;
    org_id: string;
    team_id?: string;
    title: string;
    status: 'active' | 'archived';
    created_at: string;
};

export type Message = {
    id: string;
    thread_id: string;
    org_id: string;
    sender_id: string;
    content: string;
    created_at: string;
    edited_at?: string;
    deleted_at?: string;
    users?: {
        display_name: string;
        email: string;
    };
};
export type Listing = {
    id: string;
    org_id: string;
    vendor_id: string;
    title: string;
    description: string;
    price: number;
    category_id?: string | null;
    status: 'active' | 'inactive';
    created_at: string;
};

export type Category = {
    id: string;
    org_id: string;
    name: string;
    created_at: string;
};

export type PaymentGateway = {
    id: string;
    org_id: string;
    name: string;
    type: string;
    is_active: boolean;
    created_at: string;
};
