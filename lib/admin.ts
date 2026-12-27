import { supabase } from "./supabase";

export const ADMIN_EMAIL = "atakandal@hotmail.com";

export function isAdminUser(email?: string | null): boolean {
    return (email ?? "").trim().toLowerCase() === ADMIN_EMAIL;
}

export interface QuickProfile {
    id: string;
    name: string;
    email: string;
    color: string;
    sort_order: number;
    created_at?: string;
}

export interface RegisteredMember {
    id: string;
    email: string;
    full_name: string | null;
    created_at: string;
    last_sign_in_at: string | null;
}

export const PROFILE_COLOR_OPTIONS = [
    { label: "İndigo", value: "bg-indigo-500" },
    { label: "Turuncu", value: "bg-orange-500" },
    { label: "Zümrüt", value: "bg-emerald-500" },
    { label: "Pembe", value: "bg-pink-500" },
    { label: "Camgöbeği", value: "bg-cyan-500" },
    { label: "Mor", value: "bg-violet-500" },
    { label: "Mavi", value: "bg-blue-500" },
    { label: "Kırmızı", value: "bg-rose-500" },
    { label: "Kehribar", value: "bg-amber-500" },
    { label: "Teal", value: "bg-teal-500" },
];

export const DEFAULT_QUICK_PROFILES: QuickProfile[] = [
    { id: "default-1", name: "Atakan Dal", email: "atakandal@hotmail.com", color: "bg-indigo-500", sort_order: 1 },
    { id: "default-2", name: "Ahmet Emre Demir", email: "ahmetemre.demir@outlook.com", color: "bg-orange-500", sort_order: 2 },
    { id: "default-3", name: "Furkan Payer", email: "furkanpayer.35@outlook.com", color: "bg-emerald-500", sort_order: 3 },
    { id: "default-4", name: "Elif Görkem Güler", email: "elif.gorkeguler@gmail.com", color: "bg-pink-500", sort_order: 4 },
    { id: "default-5", name: "Mert Kaan Arslan", email: "arslanmertkaan09@gmail.com", color: "bg-cyan-500", sort_order: 5 },
];

export async function fetchQuickProfiles(): Promise<{ profiles: QuickProfile[]; fromDb: boolean }> {
    try {
        const { data, error } = await supabase
            .from("quick_profiles")
            .select("*")
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true });

        if (error || !data) {
            return { profiles: DEFAULT_QUICK_PROFILES, fromDb: false };
        }

        return { profiles: data as QuickProfile[], fromDb: true };
    } catch {
        return { profiles: DEFAULT_QUICK_PROFILES, fromDb: false };
    }
}

export async function syncCurrentUserProfile(user: {
    id: string;
    email?: string | null;
    user_metadata?: { full_name?: string; name?: string };
    created_at?: string;
    last_sign_in_at?: string;
}) {
    if (!user?.id || !user.email) return;

    const fullName =
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email.split("@")[0];

    try {
        await supabase.from("user_profiles").upsert(
            {
                id: user.id,
                email: user.email.toLowerCase(),
                full_name: fullName,
                last_sign_in_at: user.last_sign_in_at || new Date().toISOString(),
            },
            { onConflict: "id" }
        );
    } catch {
        // Non-blocking: ignore if table is not created yet
    }
}
