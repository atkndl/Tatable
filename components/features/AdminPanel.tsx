"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { useShiftStore } from "@/lib/store";
import {
    isAdminUser,
    QuickProfile,
    RegisteredMember,
    UsageEvent,
    UsageEventType,
    PROFILE_COLOR_OPTIONS,
    DEFAULT_QUICK_PROFILES,
    uploadQuickProfileAvatar,
    deleteQuickProfileAvatar,
} from "@/lib/admin";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    ShieldCheck,
    Users,
    UserPlus,
    Trash2,
    Edit2,
    Check,
    X,
    ArrowUp,
    ArrowDown,
    Search,
    RefreshCw,
    Lock,
    AlertTriangle,
    Sparkles,
    PlusCircle,
    Activity,
    BarChart3,
    Database,
    LogIn,
    Clock,
    Award,
    BookOpen,
    CalendarPlus,
    Wallet,
    LayoutTemplate,
    Camera,
    ImageOff,
} from "lucide-react";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
    Legend,
} from "recharts";
import { cn } from "@/lib/utils";

type AdminSection = "stats" | "profiles" | "members";
type MemberSortKey = "activity" | "logins" | "data" | "recent" | "joined";

const EVENT_LABELS: Record<
    UsageEventType,
    { label: string; badge: string; icon: typeof LogIn }
> = {
    login: {
        label: "Sisteme giriş yaptı",
        badge: "bg-indigo-50 text-indigo-700 border-indigo-200",
        icon: LogIn,
    },
    visit: {
        label: "Uygulamayı ziyaret etti",
        badge: "bg-sky-50 text-sky-700 border-sky-200",
        icon: Activity,
    },
    shift_added: {
        label: "Yeni mesai kaydı girdi",
        badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: CalendarPlus,
    },
    shift_deleted: {
        label: "Mesai kaydı sildi",
        badge: "bg-rose-50 text-rose-700 border-rose-200",
        icon: Trash2,
    },
    template_added: {
        label: "Mesai taslağı kaydetti",
        badge: "bg-amber-50 text-amber-700 border-amber-200",
        icon: LayoutTemplate,
    },
    salary_updated: {
        label: "Aylık maaş kaydını güncelledi",
        badge: "bg-violet-50 text-violet-700 border-violet-200",
        icon: Wallet,
    },
    lesson_plans_view: {
        label: "Ders planlarını görüntüledi",
        badge: "bg-teal-50 text-teal-700 border-teal-200",
        icon: BookOpen,
    },
};

function formatDateTime(iso?: string | null) {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleString("tr-TR", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return "—";
    }
}

function formatRelativeTime(iso?: string | null) {
    if (!iso) return "Henüz yok";
    const diffMs = Date.now() - new Date(iso).getTime();
    if (diffMs < 0) return "Az önce";
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Az önce";
    if (mins < 60) return `${mins} dk önce`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} sa önce`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} gün önce`;
    const months = Math.floor(days / 30);
    return `${months} ay önce`;
}

function getLatestSeen(m: RegisteredMember): string | null {
    const a = m.last_active_at ? new Date(m.last_active_at).getTime() : 0;
    const b = m.last_sign_in_at ? new Date(m.last_sign_in_at).getTime() : 0;
    if (a === 0 && b === 0) return null;
    return a >= b ? m.last_active_at : m.last_sign_in_at;
}

export function AdminPanel() {
    const { user } = useShiftStore();

    const [activeSection, setActiveSection] = useState<AdminSection>("stats");
    const [quickProfiles, setQuickProfiles] = useState<QuickProfile[]>([]);
    const [members, setMembers] = useState<RegisteredMember[]>([]);
    const [events, setEvents] = useState<UsageEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [dbReady, setDbReady] = useState(true);
    const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

    // Add New Quick Profile Form
    const [newName, setNewName] = useState("");
    const [newEmail, setNewEmail] = useState("");
    const [newColor, setNewColor] = useState("bg-indigo-500");
    const [newAvatarFile, setNewAvatarFile] = useState<File | null>(null);
    const [newAvatarPreview, setNewAvatarPreview] = useState<string | null>(null);
    const newAvatarInputRef = useRef<HTMLInputElement | null>(null);

    // Inline Edit Quick Profile
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState("");
    const [editEmail, setEditEmail] = useState("");
    const [editColor, setEditColor] = useState("bg-indigo-500");
    const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(null);
    const [editAvatarFile, setEditAvatarFile] = useState<File | null>(null);
    const [editAvatarPreview, setEditAvatarPreview] = useState<string | null>(null);
    const [editRemoveAvatar, setEditRemoveAvatar] = useState(false);
    const editAvatarInputRef = useRef<HTMLInputElement | null>(null);

    // Quick-upload PP directly from profile row
    const [quickUploadProfile, setQuickUploadProfile] = useState<QuickProfile | null>(null);
    const quickUploadInputRef = useRef<HTMLInputElement | null>(null);

    // Filters & Sorting
    const [memberSearch, setMemberSearch] = useState("");
    const [sortBy, setSortBy] = useState<MemberSortKey>("recent");
    const [eventFilterUser, setEventFilterUser] = useState<string>("all");

    const loadAdminData = useCallback(async () => {
        if (!isAdminUser(user?.email)) return;
        setLoading(true);
        setStatusMessage(null);

        try {
            const [qpRes, memRes, evtRes] = await Promise.all([
                supabase
                    .from("quick_profiles")
                    .select("*")
                    .order("sort_order", { ascending: true })
                    .order("created_at", { ascending: true }),
                supabase
                    .from("user_profiles")
                    .select("*")
                    .order("last_active_at", { ascending: false, nullsFirst: false }),
                supabase
                    .from("usage_events")
                    .select("*")
                    .order("created_at", { ascending: false })
                    .limit(250),
            ]);

            if (qpRes.error || memRes.error) {
                setDbReady(false);
                setQuickProfiles(
                    !qpRes.error && qpRes.data
                        ? (qpRes.data as QuickProfile[])
                        : DEFAULT_QUICK_PROFILES
                );
                if (!memRes.error && memRes.data) {
                    setMembers(memRes.data as RegisteredMember[]);
                }
            } else {
                setDbReady(true);
                setQuickProfiles((qpRes.data as QuickProfile[]) || []);
                setMembers((memRes.data as RegisteredMember[]) || []);
            }

            if (!evtRes.error && evtRes.data) {
                setEvents(evtRes.data as UsageEvent[]);
            }
        } catch {
            setDbReady(false);
            setQuickProfiles(DEFAULT_QUICK_PROFILES);
        } finally {
            setLoading(false);
        }
    }, [user?.email]);

    useEffect(() => {
        loadAdminData();
    }, [loadAdminData]);

    // Map email -> display name for activity timeline
    const nameByEmail = useMemo(() => {
        const map = new Map<string, string>();
        quickProfiles.forEach((p) => map.set(p.email.toLowerCase(), p.name));
        members.forEach((m) => {
            if (!map.has(m.email.toLowerCase())) {
                map.set(m.email.toLowerCase(), m.full_name || m.email.split("@")[0]);
            }
        });
        return map;
    }, [quickProfiles, members]);

    // Aggregate site-wide KPIs (strictly usage counts, zero salary/hour values)
    const stats = useMemo(() => {
        const now = Date.now();
        const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
        const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

        let totalLogins = 0;
        let totalVisits = 0;
        let totalDataEntries = 0;
        let activeLast7Days = 0;
        let activeLast30Days = 0;
        let topMember: RegisteredMember | null = null;
        let topScore = -1;

        members.forEach((m) => {
            const logins = m.login_count || 0;
            const visits = m.visit_count || 0;
            const dataEntries = (m.shift_count || 0) + (m.template_count || 0) + (m.salary_months_count || 0);

            totalLogins += logins;
            totalVisits += visits;
            totalDataEntries += dataEntries;

            const lastSeen = getLatestSeen(m);
            if (lastSeen) {
                const ts = new Date(lastSeen).getTime();
                if (ts >= sevenDaysAgo) activeLast7Days += 1;
                if (ts >= thirtyDaysAgo) activeLast30Days += 1;
            }

            const score = logins * 2 + visits + dataEntries;
            if (score > topScore) {
                topScore = score;
                topMember = m;
            }
        });

        return {
            totalMembers: members.length,
            activeLast7Days,
            activeLast30Days,
            totalLogins,
            totalVisits,
            totalSessions: totalLogins + totalVisits,
            totalDataEntries,
            topMember: topMember as RegisteredMember | null,
        };
    }, [members]);

    // Last 14 days daily usage chart data
    const dailyChartData = useMemo(() => {
        const days: { dateKey: string; label: string; girisZiyaret: number; veriIslem: number }[] = [];
        const byKey = new Map<string, { girisZiyaret: number; veriIslem: number }>();

        for (let i = 13; i >= 0; i--) {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() - i);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const label = d.toLocaleDateString("tr-TR", { day: "2-digit", month: "short" });
            byKey.set(key, { girisZiyaret: 0, veriIslem: 0 });
            days.push({ dateKey: key, label, girisZiyaret: 0, veriIslem: 0 });
        }

        events.forEach((ev) => {
            const d = new Date(ev.created_at);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const bucket = byKey.get(key);
            if (!bucket) return;
            if (ev.event_type === "login" || ev.event_type === "visit" || ev.event_type === "lesson_plans_view") {
                bucket.girisZiyaret += ev.item_count || 1;
            } else {
                bucket.veriIslem += ev.item_count || 1;
            }
        });

        return days.map((item) => ({
            ...item,
            ...(byKey.get(item.dateKey) || { girisZiyaret: 0, veriIslem: 0 }),
        }));
    }, [events]);

    // Per-member comparison chart data
    const memberChartData = useMemo(() => {
        return [...members]
            .map((m) => ({
                name: (m.full_name || m.email.split("@")[0]).split(" ")[0],
                fullName: m.full_name || m.email,
                giris: (m.login_count || 0) + (m.visit_count || 0),
                veri: (m.shift_count || 0) + (m.template_count || 0) + (m.salary_months_count || 0),
            }))
            .sort((a, b) => b.giris + b.veri - (a.giris + a.veri))
            .slice(0, 10);
    }, [members]);

    // Sorted & filtered members
    const sortedMembers = useMemo(() => {
        const q = memberSearch.trim().toLowerCase();
        const filtered = members.filter((m) => {
            if (!q) return true;
            return (
                m.email.toLowerCase().includes(q) ||
                (m.full_name || "").toLowerCase().includes(q)
            );
        });

        return filtered.sort((a, b) => {
            const dataA = (a.shift_count || 0) + (a.template_count || 0) + (a.salary_months_count || 0);
            const dataB = (b.shift_count || 0) + (b.template_count || 0) + (b.salary_months_count || 0);
            const sessA = (a.login_count || 0) + (a.visit_count || 0);
            const sessB = (b.login_count || 0) + (b.visit_count || 0);
            const lastA = new Date(getLatestSeen(a) || a.created_at).getTime();
            const lastB = new Date(getLatestSeen(b) || b.created_at).getTime();

            switch (sortBy) {
                case "logins":
                    return sessB - sessA || lastB - lastA;
                case "data":
                    return dataB - dataA || lastB - lastA;
                case "activity":
                    return sessB + dataB - (sessA + dataA);
                case "joined":
                    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
                case "recent":
                default:
                    return lastB - lastA;
            }
        });
    }, [members, memberSearch, sortBy]);

    const filteredEvents = useMemo(() => {
        if (eventFilterUser === "all") return events.slice(0, 40);
        return events.filter((e) => e.user_email.toLowerCase() === eventFilterUser).slice(0, 40);
    }, [events, eventFilterUser]);

    // Strict client guard (also enforced by Supabase RLS)
    if (!isAdminUser(user?.email)) {
        return null;
    }

    const showNotice = (type: "success" | "error", text: string) => {
        setStatusMessage({ type, text });
        setTimeout(() => {
            setStatusMessage((prev) => (prev?.text === text ? null : prev));
        }, 4500);
    };

    const handleNewAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            showNotice("error", "Lütfen yalnızca resim dosyası seçin.");
            return;
        }
        if (newAvatarPreview) URL.revokeObjectURL(newAvatarPreview);
        setNewAvatarFile(file);
        setNewAvatarPreview(URL.createObjectURL(file));
        e.target.value = "";
    };

    const clearNewAvatar = () => {
        if (newAvatarPreview) URL.revokeObjectURL(newAvatarPreview);
        setNewAvatarFile(null);
        setNewAvatarPreview(null);
    };

    const handleAddQuickProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = newName.trim();
        const trimmedEmail = newEmail.trim().toLowerCase();
        if (!trimmedName || !trimmedEmail) return;

        setSaving(true);
        try {
            let uploadedAvatarUrl: string | null = null;
            if (newAvatarFile) {
                uploadedAvatarUrl = await uploadQuickProfileAvatar(newAvatarFile, trimmedEmail);
            }

            const nextOrder =
                quickProfiles.length > 0
                    ? Math.max(...quickProfiles.map((p) => p.sort_order || 0)) + 1
                    : 1;

            const { error } = await supabase.from("quick_profiles").insert({
                name: trimmedName,
                email: trimmedEmail,
                color: newColor,
                avatar_url: uploadedAvatarUrl,
                sort_order: nextOrder,
            });

            if (error) {
                if (uploadedAvatarUrl) await deleteQuickProfileAvatar(uploadedAvatarUrl);
                if (error.code === "23505") {
                    showNotice("error", "Bu e-posta adresi zaten hızlı giriş listesinde mevcut.");
                } else {
                    showNotice("error", `Eklenemedi: ${error.message}`);
                }
                return;
            }

            setNewName("");
            setNewEmail("");
            setNewColor("bg-indigo-500");
            clearNewAvatar();
            await loadAdminData();
            showNotice("success", `${trimmedName} hızlı giriş profillerine eklendi.`);
        } catch (err: any) {
            showNotice("error", err?.message || "Profil eklenirken bir hata oluştu.");
        } finally {
            setSaving(false);
        }
    };

    const handlePromoteMemberToQuickProfile = async (member: RegisteredMember) => {
        const displayName = (member.full_name || member.email.split("@")[0]).trim();
        const randomColor =
            PROFILE_COLOR_OPTIONS[quickProfiles.length % PROFILE_COLOR_OPTIONS.length].value;

        setSaving(true);
        try {
            const nextOrder =
                quickProfiles.length > 0
                    ? Math.max(...quickProfiles.map((p) => p.sort_order || 0)) + 1
                    : 1;

            const { error } = await supabase.from("quick_profiles").insert({
                name: displayName,
                email: member.email.toLowerCase(),
                color: randomColor,
                sort_order: nextOrder,
            });

            if (error) {
                showNotice("error", `Hızlı girişe eklenemedi: ${error.message}`);
                return;
            }

            await loadAdminData();
            showNotice("success", `${displayName} hızlı giriş ekranına eklendi.`);
        } finally {
            setSaving(false);
        }
    };

    const startEditing = (profile: QuickProfile) => {
        if (editAvatarPreview) URL.revokeObjectURL(editAvatarPreview);
        setEditingId(profile.id);
        setEditName(profile.name);
        setEditEmail(profile.email);
        setEditColor(profile.color);
        setEditAvatarUrl(profile.avatar_url || null);
        setEditAvatarFile(null);
        setEditAvatarPreview(null);
        setEditRemoveAvatar(false);
    };

    const cancelEditing = () => {
        if (editAvatarPreview) URL.revokeObjectURL(editAvatarPreview);
        setEditingId(null);
        setEditAvatarFile(null);
        setEditAvatarPreview(null);
        setEditRemoveAvatar(false);
    };

    const handleEditAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            showNotice("error", "Lütfen yalnızca resim dosyası seçin.");
            return;
        }
        if (editAvatarPreview) URL.revokeObjectURL(editAvatarPreview);
        setEditAvatarFile(file);
        setEditAvatarPreview(URL.createObjectURL(file));
        setEditRemoveAvatar(false);
        e.target.value = "";
    };

    const handleQuickUploadFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        const target = quickUploadProfile;
        e.target.value = "";
        setQuickUploadProfile(null);
        if (!file || !target) return;

        setSaving(true);
        try {
            const newUrl = await uploadQuickProfileAvatar(file, target.email);
            const { error } = await supabase
                .from("quick_profiles")
                .update({ avatar_url: newUrl })
                .eq("id", target.id);

            if (error) {
                await deleteQuickProfileAvatar(newUrl);
                showNotice("error", `Fotoğraf kaydedilemedi: ${error.message}`);
                return;
            }

            if (target.avatar_url) {
                await deleteQuickProfileAvatar(target.avatar_url);
            }
            await loadAdminData();
            showNotice("success", `${target.name} için profil fotoğrafı güncellendi.`);
        } catch (err: any) {
            showNotice("error", err?.message || "Fotoğraf yüklenemedi.");
        } finally {
            setSaving(false);
        }
    };

    const handleQuickRemoveAvatar = async (profile: QuickProfile) => {
        if (!profile.avatar_url) return;
        setSaving(true);
        try {
            const oldUrl = profile.avatar_url;
            const { error } = await supabase
                .from("quick_profiles")
                .update({ avatar_url: null })
                .eq("id", profile.id);

            if (error) {
                showNotice("error", `Fotoğraf kaldırılamadı: ${error.message}`);
                return;
            }

            await deleteQuickProfileAvatar(oldUrl);
            await loadAdminData();
            showNotice("success", `${profile.name} fotoğrafı kaldırıldı, renk ve harf görünümüne dönüldü.`);
        } finally {
            setSaving(false);
        }
    };

    const handleSaveEdit = async (id: string) => {
        const trimmedName = editName.trim();
        const trimmedEmail = editEmail.trim().toLowerCase();
        if (!trimmedName || !trimmedEmail) return;

        setSaving(true);
        try {
            const previousAvatarUrl = editAvatarUrl;
            let finalAvatarUrl: string | null = editRemoveAvatar ? null : editAvatarUrl;

            if (editAvatarFile) {
                finalAvatarUrl = await uploadQuickProfileAvatar(editAvatarFile, trimmedEmail);
            }

            const { error } = await supabase
                .from("quick_profiles")
                .update({
                    name: trimmedName,
                    email: trimmedEmail,
                    color: editColor,
                    avatar_url: finalAvatarUrl,
                })
                .eq("id", id);

            if (error) {
                if (editAvatarFile && finalAvatarUrl) {
                    await deleteQuickProfileAvatar(finalAvatarUrl);
                }
                showNotice("error", `Güncellenemedi: ${error.message}`);
                return;
            }

            if (previousAvatarUrl && (editRemoveAvatar || editAvatarFile)) {
                await deleteQuickProfileAvatar(previousAvatarUrl);
            }

            cancelEditing();
            await loadAdminData();
            showNotice("success", "Profil güncellendi.");
        } catch (err: any) {
            showNotice("error", err?.message || "Profil güncellenirken bir hata oluştu.");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteQuickProfile = async (profile: QuickProfile) => {
        setSaving(true);
        try {
            const { error } = await supabase
                .from("quick_profiles")
                .delete()
                .eq("id", profile.id);

            if (error) {
                showNotice("error", `Kaldırılamadı: ${error.message}`);
                return;
            }

            if (profile.avatar_url) {
                await deleteQuickProfileAvatar(profile.avatar_url);
            }

            await loadAdminData();
            showNotice("success", `${profile.name} hızlı giriş ekranından kaldırıldı.`);
        } finally {
            setSaving(false);
        }
    };

    const handleMoveProfile = async (index: number, direction: "up" | "down") => {
        const swapIndex = direction === "up" ? index - 1 : index + 1;
        if (swapIndex < 0 || swapIndex >= quickProfiles.length) return;

        const current = quickProfiles[index];
        const target = quickProfiles[swapIndex];
        setSaving(true);
        try {
            await Promise.all([
                supabase
                    .from("quick_profiles")
                    .update({ sort_order: target.sort_order ?? swapIndex + 1 })
                    .eq("id", current.id),
                supabase
                    .from("quick_profiles")
                    .update({ sort_order: current.sort_order ?? index + 1 })
                    .eq("id", target.id),
            ]);
            await loadAdminData();
        } finally {
            setSaving(false);
        }
    };

    const quickProfileEmails = new Set(quickProfiles.map((p) => p.email.toLowerCase()));

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Top Banner */}
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 rounded-2xl p-5 md:p-6 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 px-2.5 py-1 rounded-full">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Yalnızca Atakan Dal Hesabına Özel</span>
                    </div>
                    <h2 className="text-xl md:text-2xl font-extrabold tracking-tight">
                        Yönetim Paneli
                    </h2>
                    <p className="text-xs md:text-sm text-indigo-100">
                        Site kullanım istatistiklerini, giriş sıklıklarını ve hızlı giriş profillerini yönetin.
                    </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                    <div className="bg-white/15 backdrop-blur-xs rounded-xl px-3.5 py-2 text-center border border-white/15">
                        <div className="text-lg font-extrabold">{stats.totalMembers}</div>
                        <div className="text-[11px] text-indigo-100 font-medium">Üye</div>
                    </div>
                    <div className="bg-white/15 backdrop-blur-xs rounded-xl px-3.5 py-2 text-center border border-white/15">
                        <div className="text-lg font-extrabold">{stats.totalSessions}</div>
                        <div className="text-[11px] text-indigo-100 font-medium">Giriş / Ziyaret</div>
                    </div>
                    <div className="bg-white/15 backdrop-blur-xs rounded-xl px-3.5 py-2 text-center border border-white/15">
                        <div className="text-lg font-extrabold">{quickProfiles.length}</div>
                        <div className="text-[11px] text-indigo-100 font-medium">Hızlı Profil</div>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={loadAdminData}
                        disabled={loading}
                        className="bg-white/15 border-white/30 text-white hover:bg-white/25 hover:text-white h-10 px-3"
                        title="Verileri Yenile"
                    >
                        <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
                    </Button>
                </div>
            </div>

            {/* Internal Section Tabs */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="inline-flex items-center p-1 rounded-xl border bg-white border-slate-200 shadow-2xs">
                    <button
                        type="button"
                        onClick={() => setActiveSection("stats")}
                        className={cn(
                            "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all",
                            activeSection === "stats"
                                ? "bg-indigo-600 text-white shadow-xs"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                        )}
                    >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>Kullanım İstatistikleri</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSection("profiles")}
                        className={cn(
                            "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all",
                            activeSection === "profiles"
                                ? "bg-indigo-600 text-white shadow-xs"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                        )}
                    >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Hızlı Giriş Profilleri ({quickProfiles.length})</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSection("members")}
                        className={cn(
                            "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all",
                            activeSection === "members"
                                ? "bg-indigo-600 text-white shadow-xs"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                        )}
                    >
                        <Users className="w-3.5 h-3.5" />
                        <span>Kayıtlı Üyeler ({members.length})</span>
                    </button>
                </div>

                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                    <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Özel maaş/saat bilgileri toplanmaz — yalnızca kullanım adetleri gösterilir.</span>
                </div>
            </div>

            {/* Supabase Setup Warning if needed */}
            {!dbReady && !loading && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3 text-amber-900">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm space-y-1">
                        <p className="font-bold">Supabase tablolarına erişilemedi.</p>
                        <p className="text-amber-800">
                            Lütfen oturumunuzun aktif olduğundan ve Supabase migration kurulumunun tamamlandığından emin olun.
                        </p>
                    </div>
                </div>
            )}

            {/* Status Toast */}
            {statusMessage && (
                <div
                    className={cn(
                        "p-3.5 rounded-xl border text-sm font-medium flex items-center justify-between",
                        statusMessage.type === "success"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-red-50 border-red-200 text-red-800"
                    )}
                >
                    <span>{statusMessage.text}</span>
                    <button
                        type="button"
                        onClick={() => setStatusMessage(null)}
                        className="text-current opacity-60 hover:opacity-100"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* ================================================================= */}
            {/* TAB 1: KULLANIM İSTATİSTİKLERİ                                    */}
            {/* ================================================================= */}
            {activeSection === "stats" && (
                <div className="space-y-6">
                    {/* 4 KPI Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <Card className="bg-white border-slate-200 shadow-xs">
                            <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
                                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                    Aktif Üyeler
                                </CardTitle>
                                <div className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
                                    <Users className="w-4 h-4" />
                                </div>
                            </CardHeader>
                            <CardContent className="px-4 pb-4 pt-1">
                                <div className="text-2xl font-extrabold text-slate-900">
                                    {stats.activeLast7Days}{" "}
                                    <span className="text-sm font-semibold text-slate-400">
                                        / {stats.totalMembers}
                                    </span>
                                </div>
                                <p className="text-[11px] font-medium text-slate-500 mt-1">
                                    Son 7 günde aktif • Son 30 gün: <strong>{stats.activeLast30Days}</strong>
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="bg-white border-slate-200 shadow-xs">
                            <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
                                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                    Giriş & Ziyaret
                                </CardTitle>
                                <div className="w-7 h-7 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600">
                                    <LogIn className="w-4 h-4" />
                                </div>
                            </CardHeader>
                            <CardContent className="px-4 pb-4 pt-1">
                                <div className="text-2xl font-extrabold text-slate-900">
                                    {stats.totalSessions}
                                </div>
                                <p className="text-[11px] font-medium text-slate-500 mt-1">
                                    <strong>{stats.totalLogins}</strong> giriş • <strong>{stats.totalVisits}</strong> oturum ziyareti
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="bg-white border-slate-200 shadow-xs">
                            <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
                                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                    Girilen Veri Kaydı
                                </CardTitle>
                                <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                                    <Database className="w-4 h-4" />
                                </div>
                            </CardHeader>
                            <CardContent className="px-4 pb-4 pt-1">
                                <div className="text-2xl font-extrabold text-slate-900">
                                    {stats.totalDataEntries}{" "}
                                    <span className="text-sm font-semibold text-slate-400">adet</span>
                                </div>
                                <p className="text-[11px] font-medium text-slate-500 mt-1">
                                    Tüm üyelerin toplam kayıt sayısı (tutar gizli)
                                </p>
                            </CardContent>
                        </Card>

                        <Card className="bg-white border-slate-200 shadow-xs">
                            <CardHeader className="flex flex-row items-center justify-between pb-1 pt-4 px-4">
                                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                    En Aktif Üye
                                </CardTitle>
                                <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                                    <Award className="w-4 h-4" />
                                </div>
                            </CardHeader>
                            <CardContent className="px-4 pb-4 pt-1">
                                <div className="text-lg font-extrabold text-slate-900 truncate">
                                    {stats.topMember
                                        ? stats.topMember.full_name || stats.topMember.email.split("@")[0]
                                        : "—"}
                                </div>
                                <p className="text-[11px] font-medium text-slate-500 mt-1 truncate">
                                    {stats.topMember
                                        ? `${(stats.topMember.login_count || 0) + (stats.topMember.visit_count || 0)} giriş/ziyaret • ${(stats.topMember.shift_count || 0) + (stats.topMember.template_count || 0) + (stats.topMember.salary_months_count || 0)} veri`
                                        : "Henüz veri yok"}
                                </p>
                            </CardContent>
                        </Card>
                    </div>

                    {/* 2 Charts Row */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Daily Activity Chart */}
                        <Card className="bg-white border-slate-200 shadow-xs">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                    <Activity className="w-4 h-4 text-indigo-600" />
                                    Son 14 Günlük Kullanım Hareketliliği
                                </CardTitle>
                                <CardDescription className="text-xs text-slate-500">
                                    Günlük giriş/ziyaret ve veri ekleme/güncelleme adetleri
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="h-[240px] w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={dailyChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} />
                                            <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: "#ffffff",
                                                    borderColor: "#e2e8f0",
                                                    borderRadius: "10px",
                                                    fontSize: "12px",
                                                    color: "#0f172a",
                                                }}
                                            />
                                            <Legend wrapperStyle={{ fontSize: "11px" }} />
                                            <Bar dataKey="girisZiyaret" name="Giriş & Ziyaret" fill="#6366f1" radius={[4, 4, 0, 0]} />
                                            <Bar dataKey="veriIslem" name="Veri Kaydı" fill="#10b981" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Per-Member Engagement Chart */}
                        <Card className="bg-white border-slate-200 shadow-xs">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                    <BarChart3 className="w-4 h-4 text-emerald-600" />
                                    Üye Bazlı Kullanım Karşılaştırması
                                </CardTitle>
                                <CardDescription className="text-xs text-slate-500">
                                    Kim kaç kez girdi ve toplam kaç adet veri girişi yaptı
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="h-[240px] w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={memberChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
                                            <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: "#ffffff",
                                                    borderColor: "#e2e8f0",
                                                    borderRadius: "10px",
                                                    fontSize: "12px",
                                                    color: "#0f172a",
                                                }}
                                                labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName || ""}
                                            />
                                            <Legend wrapperStyle={{ fontSize: "11px" }} />
                                            <Bar dataKey="giris" name="Giriş & Ziyaret" fill="#6366f1" radius={[4, 4, 0, 0]} />
                                            <Bar dataKey="veri" name="Girilen Kayıt" fill="#10b981" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Detailed Usage Table + Live Activity Timeline */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        {/* Per-User Detailed Usage Table */}
                        <Card className="lg:col-span-8 bg-white border-slate-200 shadow-xs">
                            <CardHeader className="pb-3">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                        <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                            <Users className="w-4 h-4 text-indigo-600" />
                                            Üye Kullanım Detayları
                                        </CardTitle>
                                        <CardDescription className="text-xs text-slate-500 mt-0.5">
                                            Giriş sayısı, son aktiflik ve toplam kayıt adetleri (tutar ve saatler tamamen gizli)
                                        </CardDescription>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <select
                                            value={sortBy}
                                            onChange={(e) => setSortBy(e.target.value as MemberSortKey)}
                                            className="h-8 text-xs font-semibold rounded-md border border-slate-300 bg-white text-slate-800 px-2 outline-none"
                                        >
                                            <option value="recent">Son Aktifliğe Göre</option>
                                            <option value="activity">Toplam Aktiviteye Göre</option>
                                            <option value="logins">Giriş Sayısına Göre</option>
                                            <option value="data">Veri Adedine Göre</option>
                                            <option value="joined">Kayıt Tarihine Göre</option>
                                        </select>
                                        <div className="relative w-44">
                                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                                            <Input
                                                type="text"
                                                placeholder="Üye ara..."
                                                value={memberSearch}
                                                onChange={(e) => setMemberSearch(e.target.value)}
                                                className="h-8 pl-8 text-xs bg-white border-slate-300 text-slate-900"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="overflow-x-auto rounded-xl border border-slate-200">
                                    <table className="w-full text-xs text-left">
                                        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 font-bold border-b border-slate-200">
                                            <tr>
                                                <th className="px-3 py-2.5">Üye</th>
                                                <th className="px-3 py-2.5 text-center">Giriş</th>
                                                <th className="px-3 py-2.5 text-center">Ziyaret</th>
                                                <th className="px-3 py-2.5 text-center">Veri Kaydı</th>
                                                <th className="px-3 py-2.5 text-right">Son Aktiflik</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {loading ? (
                                                <tr>
                                                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                                                        İstatistikler yükleniyor...
                                                    </td>
                                                </tr>
                                            ) : sortedMembers.length === 0 ? (
                                                <tr>
                                                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                                                        Kayıt bulunamadı.
                                                    </td>
                                                </tr>
                                            ) : (
                                                sortedMembers.map((m) => {
                                                    const displayName = m.full_name || m.email.split("@")[0];
                                                    const totalData =
                                                        (m.shift_count || 0) +
                                                        (m.template_count || 0) +
                                                        (m.salary_months_count || 0);
                                                    const lastSeen = getLatestSeen(m);
                                                    return (
                                                        <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                                                            <td className="px-3 py-2.5">
                                                                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                                    <span>{displayName}</span>
                                                                    {isAdminUser(m.email) && (
                                                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                                                                            Admin
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div className="text-[11px] text-slate-500">{m.email}</div>
                                                            </td>
                                                            <td className="px-3 py-2.5 text-center">
                                                                <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold border border-indigo-200">
                                                                    {m.login_count || 0}
                                                                </span>
                                                            </td>
                                                            <td className="px-3 py-2.5 text-center">
                                                                <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 font-bold border border-sky-200">
                                                                    {m.visit_count || 0}
                                                                </span>
                                                            </td>
                                                            <td className="px-3 py-2.5 text-center">
                                                                <div className="inline-flex flex-col items-center">
                                                                    <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                                                                        {totalData}
                                                                    </span>
                                                                    <span className="text-[10px] text-slate-400 mt-0.5">
                                                                        {m.shift_count || 0}m · {m.salary_months_count || 0}a · {m.template_count || 0}t
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                                                <div className="font-semibold text-slate-800">
                                                                    {formatRelativeTime(lastSeen)}
                                                                </div>
                                                                <div className="text-[10px] text-slate-400">
                                                                    {formatDateTime(lastSeen)}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                                <p className="text-[10px] text-slate-400 mt-2">
                                    * Veri Kaydı kırılımı: <strong>m</strong> = mesai kaydı adedi, <strong>a</strong> = maaş girilen ay adedi, <strong>t</strong> = şablon adedi.
                                </p>
                            </CardContent>
                        </Card>

                        {/* Recent Activity Timeline */}
                        <Card className="lg:col-span-4 bg-white border-slate-200 shadow-xs flex flex-col">
                            <CardHeader className="pb-3">
                                <div className="flex items-center justify-between gap-2">
                                    <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                        <Clock className="w-4 h-4 text-violet-600" />
                                        Son Hareketler
                                    </CardTitle>
                                    <select
                                        value={eventFilterUser}
                                        onChange={(e) => setEventFilterUser(e.target.value)}
                                        className="h-7 text-[11px] font-semibold rounded-md border border-slate-300 bg-white text-slate-800 px-2 max-w-[140px] outline-none"
                                    >
                                        <option value="all">Tüm Üyeler</option>
                                        {members.map((m) => (
                                            <option key={m.id} value={m.email.toLowerCase()}>
                                                {m.full_name || m.email.split("@")[0]}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <CardDescription className="text-xs text-slate-500">
                                    Kim ne zaman girdi veya işlem yaptı
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="flex-1 overflow-y-auto max-h-[420px] space-y-2.5 pr-2">
                                {loading ? (
                                    <div className="py-8 text-center text-xs text-slate-400">
                                        Hareketler yükleniyor...
                                    </div>
                                ) : filteredEvents.length === 0 ? (
                                    <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                                        Henüz kullanım hareketi kaydedilmemiş.
                                    </div>
                                ) : (
                                    filteredEvents.map((ev) => {
                                        const meta = EVENT_LABELS[ev.event_type] || EVENT_LABELS.visit;
                                        const EvIcon = meta.icon;
                                        const who =
                                            nameByEmail.get(ev.user_email.toLowerCase()) ||
                                            ev.user_email.split("@")[0];
                                        return (
                                            <div
                                                key={ev.id}
                                                className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/70 flex items-start gap-2.5"
                                            >
                                                <div
                                                    className={cn(
                                                        "w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5",
                                                        meta.badge
                                                    )}
                                                >
                                                    <EvIcon className="w-3.5 h-3.5" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="text-xs font-bold text-slate-900 truncate">
                                                        {who}
                                                    </div>
                                                    <div className="text-[11px] text-slate-600">
                                                        {meta.label}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                                        {formatRelativeTime(ev.created_at)} · {formatDateTime(ev.created_at)}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </div>
            )}

            {/* ================================================================= */}
            {/* TAB 2: HIZLI GİRİŞ PROFİLLERİ YÖNETİMİ                            */}
            {/* ================================================================= */}
            {activeSection === "profiles" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Add Quick Profile Card */}
                    <Card className="lg:col-span-5 bg-white border-slate-200 shadow-xs h-fit">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <UserPlus className="w-4 h-4 text-indigo-600" />
                                Hızlı Giriş Profili Ekle
                            </CardTitle>
                            <CardDescription className="text-xs text-slate-500">
                                Giriş ekranında kart olarak görünecek yeni bir profil ekleyin. Kullanıcı ilk girişinde kendi şifresini belirleyebilir.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleAddQuickProfile} className="space-y-4">
                                {/* Hidden File Input for New Profile PP */}
                                <input
                                    ref={newAvatarInputRef}
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={handleNewAvatarSelect}
                                />

                                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div
                                            className={cn(
                                                "w-14 h-14 rounded-xl flex items-center justify-center text-xl font-bold text-white shadow-sm shrink-0 overflow-hidden",
                                                !newAvatarPreview && newColor
                                            )}
                                        >
                                            {newAvatarPreview ? (
                                                <img
                                                    src={newAvatarPreview}
                                                    alt="PP Önizleme"
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                (newName.trim() || "?").charAt(0).toUpperCase()
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-sm font-bold text-slate-900 truncate">
                                                {newName.trim() || "Profil Adı Önizleme"}
                                            </div>
                                            <div className="text-xs text-slate-500 truncate">
                                                {newEmail.trim() || "ornek@email.com"}
                                            </div>
                                            <div className="flex items-center gap-1.5 mt-1.5">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => newAvatarInputRef.current?.click()}
                                                    className="h-6 px-2 text-[11px] font-semibold bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                                                >
                                                    <Camera className="w-3 h-3 mr-1 text-indigo-600" />
                                                    {newAvatarPreview ? "Resmi Değiştir" : "PP Seç"}
                                                </Button>
                                                {newAvatarPreview && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={clearNewAvatar}
                                                        className="h-6 px-2 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                                    >
                                                        <ImageOff className="w-3 h-3 mr-1" />
                                                        Kaldır
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="qp-name" className="text-slate-700 font-semibold text-xs">
                                        Ad Soyad
                                    </Label>
                                    <Input
                                        id="qp-name"
                                        type="text"
                                        placeholder="Örn: Zeynep Yılmaz"
                                        value={newName}
                                        onChange={(e) => setNewName(e.target.value)}
                                        className="bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                                        required
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="qp-email" className="text-slate-700 font-semibold text-xs">
                                        E-posta Adresi
                                    </Label>
                                    <Input
                                        id="qp-email"
                                        type="email"
                                        placeholder="ornek@gmail.com"
                                        value={newEmail}
                                        onChange={(e) => setNewEmail(e.target.value)}
                                        className="bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                                        required
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label className="text-slate-700 font-semibold text-xs">
                                        Kart Rengi
                                    </Label>
                                    <div className="flex flex-wrap gap-2">
                                        {PROFILE_COLOR_OPTIONS.map((c) => (
                                            <button
                                                key={c.value}
                                                type="button"
                                                onClick={() => setNewColor(c.value)}
                                                title={c.label}
                                                className={cn(
                                                    "w-7 h-7 rounded-full transition-all flex items-center justify-center",
                                                    c.value,
                                                    newColor === c.value
                                                        ? "ring-2 ring-offset-2 ring-slate-900 scale-110"
                                                        : "opacity-80 hover:opacity-100"
                                                )}
                                            >
                                                {newColor === c.value && (
                                                    <Check className="w-3.5 h-3.5 text-white" />
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <Button
                                    type="submit"
                                    disabled={saving || !dbReady}
                                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                                >
                                    <PlusCircle className="w-4 h-4 mr-2" />
                                    Hızlı Profillere Ekle
                                </Button>
                            </form>
                        </CardContent>
                    </Card>

                    {/* Active Quick Profiles List */}
                    <Card className="lg:col-span-7 bg-white border-slate-200 shadow-xs">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-amber-500" />
                                Giriş Ekranındaki Profiller ({quickProfiles.length})
                            </CardTitle>
                            <CardDescription className="text-xs text-slate-500">
                                Bir profili buradan kaldırmak kullanıcının hesabını veya verilerini silmez, yalnızca hızlı giriş kartını gizler.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-2.5">
                            {/* Hidden File Input for Quick PP Upload on Any Profile Row */}
                            <input
                                ref={quickUploadInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleQuickUploadFileChange}
                            />
                            <input
                                ref={editAvatarInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleEditAvatarSelect}
                            />

                            {loading ? (
                                <div className="py-8 text-center text-sm text-slate-400">
                                    Yükleniyor...
                                </div>
                            ) : quickProfiles.length === 0 ? (
                                <div className="py-8 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
                                    Henüz hızlı giriş profili eklenmemiş.
                                </div>
                            ) : (
                                quickProfiles.map((profile, idx) => {
                                    const isEditing = editingId === profile.id;
                                    const editDisplayAvatar = editRemoveAvatar
                                        ? null
                                        : editAvatarPreview || editAvatarUrl;
                                    return (
                                        <div
                                            key={profile.id}
                                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition-colors"
                                        >
                                            {isEditing ? (
                                                <div className="space-y-3">
                                                    {/* Edit PP Preview & Controls */}
                                                    <div className="flex items-center gap-3 p-2.5 rounded-lg bg-white border border-slate-200">
                                                        <div
                                                            className={cn(
                                                                "w-12 h-12 rounded-lg flex items-center justify-center text-lg font-bold text-white shadow-xs shrink-0 overflow-hidden",
                                                                !editDisplayAvatar && editColor
                                                            )}
                                                        >
                                                            {editDisplayAvatar ? (
                                                                <img
                                                                    src={editDisplayAvatar}
                                                                    alt={editName}
                                                                    className="w-full h-full object-cover"
                                                                />
                                                            ) : (
                                                                (editName.trim() || "?").charAt(0).toUpperCase()
                                                            )}
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => editAvatarInputRef.current?.click()}
                                                                className="h-7 px-2.5 text-xs font-semibold bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                                                            >
                                                                <Camera className="w-3.5 h-3.5 mr-1 text-indigo-600" />
                                                                {editDisplayAvatar ? "PP Değiştir" : "PP Fotoğrafı Seç"}
                                                            </Button>
                                                            {editDisplayAvatar && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    onClick={() => {
                                                                        if (editAvatarPreview) URL.revokeObjectURL(editAvatarPreview);
                                                                        setEditAvatarFile(null);
                                                                        setEditAvatarPreview(null);
                                                                        setEditRemoveAvatar(true);
                                                                    }}
                                                                    className="h-7 px-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                                                >
                                                                    <ImageOff className="w-3.5 h-3.5 mr-1" />
                                                                    Resmi Kaldır
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <Input
                                                        value={editName}
                                                        onChange={(e) => setEditName(e.target.value)}
                                                        placeholder="Ad Soyad"
                                                        className="h-8 text-xs bg-white border-slate-300 text-slate-900"
                                                    />
                                                    <Input
                                                        type="email"
                                                        value={editEmail}
                                                        onChange={(e) => setEditEmail(e.target.value)}
                                                        placeholder="E-posta"
                                                        className="h-8 text-xs bg-white border-slate-300 text-slate-900"
                                                    />
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {PROFILE_COLOR_OPTIONS.map((c) => (
                                                            <button
                                                                key={c.value}
                                                                type="button"
                                                                onClick={() => setEditColor(c.value)}
                                                                className={cn(
                                                                    "w-5 h-5 rounded-full",
                                                                    c.value,
                                                                    editColor === c.value &&
                                                                        "ring-2 ring-offset-1 ring-slate-900"
                                                                )}
                                                            />
                                                        ))}
                                                    </div>
                                                    <div className="flex justify-end gap-1.5 pt-1">
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={cancelEditing}
                                                            className="h-7 px-2 text-xs text-slate-600"
                                                        >
                                                            <X className="w-3.5 h-3.5 mr-1" /> İptal
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            onClick={() => handleSaveEdit(profile.id)}
                                                            disabled={saving}
                                                            className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                                        >
                                                            <Check className="w-3.5 h-3.5 mr-1" /> Kaydet
                                                        </Button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div
                                                            className={cn(
                                                                "w-11 h-11 rounded-xl flex items-center justify-center text-base font-bold text-white shadow-xs shrink-0 overflow-hidden",
                                                                !profile.avatar_url && profile.color
                                                            )}
                                                        >
                                                            {profile.avatar_url ? (
                                                                <img
                                                                    src={profile.avatar_url}
                                                                    alt={profile.name}
                                                                    className="w-full h-full object-cover"
                                                                />
                                                            ) : (
                                                                profile.name.charAt(0).toUpperCase()
                                                            )}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                                                                <span>{profile.name}</span>
                                                                {isAdminUser(profile.email) && (
                                                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                                                                        Admin
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-xs text-slate-500 truncate">
                                                                {profile.email}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-0.5 shrink-0">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={saving || !dbReady}
                                                            onClick={() => {
                                                                setQuickUploadProfile(profile);
                                                                quickUploadInputRef.current?.click();
                                                            }}
                                                            className="h-7 w-7 text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700"
                                                            title={profile.avatar_url ? "PP fotoğrafını değiştir" : "PP fotoğrafı yükle"}
                                                        >
                                                            <Camera className="w-3.5 h-3.5" />
                                                        </Button>
                                                        {profile.avatar_url && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                disabled={saving || !dbReady}
                                                                onClick={() => handleQuickRemoveAvatar(profile)}
                                                                className="h-7 w-7 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                                                                title="PP fotoğrafını kaldır (renk ve harfe dön)"
                                                            >
                                                                <ImageOff className="w-3.5 h-3.5" />
                                                            </Button>
                                                        )}
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={idx === 0 || saving || !dbReady}
                                                            onClick={() => handleMoveProfile(idx, "up")}
                                                            className="h-7 w-7 text-slate-400 hover:text-slate-900"
                                                            title="Yukarı taşı"
                                                        >
                                                            <ArrowUp className="w-3.5 h-3.5" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={
                                                                idx === quickProfiles.length - 1 ||
                                                                saving ||
                                                                !dbReady
                                                            }
                                                            onClick={() => handleMoveProfile(idx, "down")}
                                                            className="h-7 w-7 text-slate-400 hover:text-slate-900"
                                                            title="Aşağı taşı"
                                                        >
                                                            <ArrowDown className="w-3.5 h-3.5" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={saving || !dbReady}
                                                            onClick={() => startEditing(profile)}
                                                            className="h-7 w-7 text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                                                            title="Düzenle"
                                                        >
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={saving || !dbReady}
                                                            onClick={() => handleDeleteQuickProfile(profile)}
                                                            className="h-7 w-7 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                                            title="Hızlı girişten çıkar"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* ================================================================= */}
            {/* TAB 3: KAYITLI ÜYELER DİZİNİ                                      */}
            {/* ================================================================= */}
            {activeSection === "members" && (
                <Card className="bg-white border-slate-200 shadow-xs">
                    <CardHeader className="pb-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                                    <Users className="w-4 h-4 text-indigo-600" />
                                    Kayıtlı Üyeler ({members.length})
                                </CardTitle>
                                <CardDescription className="text-xs text-slate-500 mt-0.5">
                                    Sisteme üye olan tüm kullanıcılar ve hızlı giriş ekranı durumları.
                                </CardDescription>
                            </div>

                            <div className="relative w-full sm:w-64">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                                <Input
                                    type="text"
                                    placeholder="İsim veya e-posta ara..."
                                    value={memberSearch}
                                    onChange={(e) => setMemberSearch(e.target.value)}
                                    className="h-8 pl-8 text-xs bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                                />
                            </div>
                        </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full text-xs text-left">
                                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 font-bold border-b border-slate-200">
                                    <tr>
                                        <th className="px-3.5 py-2.5">Üye</th>
                                        <th className="px-3.5 py-2.5 hidden sm:table-cell">Kayıt Tarihi</th>
                                        <th className="px-3.5 py-2.5 hidden md:table-cell">Son Aktiflik / Giriş</th>
                                        <th className="px-3.5 py-2.5 text-center">Oturum / Veri</th>
                                        <th className="px-3.5 py-2.5 text-right">Hızlı Giriş</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                                                Üyeler yükleniyor...
                                            </td>
                                        </tr>
                                    ) : sortedMembers.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                                                {memberSearch
                                                    ? "Aramanızla eşleşen üye bulunamadı."
                                                    : "Henüz kayıtlı üye görünmüyor."}
                                            </td>
                                        </tr>
                                    ) : (
                                        sortedMembers.map((member) => {
                                            const inQuickList = quickProfileEmails.has(
                                                member.email.toLowerCase()
                                            );
                                            const displayName =
                                                member.full_name || member.email.split("@")[0];
                                            const totalData =
                                                (member.shift_count || 0) +
                                                (member.template_count || 0) +
                                                (member.salary_months_count || 0);
                                            return (
                                                <tr
                                                    key={member.id}
                                                    className="hover:bg-slate-50/80 transition-colors"
                                                >
                                                    <td className="px-3.5 py-3">
                                                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                            <span>{displayName}</span>
                                                            {isAdminUser(member.email) && (
                                                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                                                                    Admin
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-[11px] text-slate-500">
                                                            {member.email}
                                                        </div>
                                                    </td>
                                                    <td className="px-3.5 py-3 text-slate-600 hidden sm:table-cell whitespace-nowrap">
                                                        {formatDateTime(member.created_at)}
                                                    </td>
                                                    <td className="px-3.5 py-3 text-slate-600 hidden md:table-cell whitespace-nowrap">
                                                        <div className="font-semibold text-slate-800">
                                                            {formatRelativeTime(getLatestSeen(member))}
                                                        </div>
                                                        <div className="text-[10px] text-slate-400">
                                                            {formatDateTime(getLatestSeen(member))}
                                                        </div>
                                                    </td>
                                                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                                                        <span className="font-bold text-indigo-700" title="Giriş + Ziyaret">
                                                            {(member.login_count || 0) + (member.visit_count || 0)}
                                                        </span>
                                                        <span className="text-slate-400 mx-1">/</span>
                                                        <span className="font-bold text-emerald-700" title="Toplam Veri Kaydı">
                                                            {totalData}
                                                        </span>
                                                    </td>
                                                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                                                        {inQuickList ? (
                                                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                                <Check className="w-3 h-3" />
                                                                Listede
                                                            </span>
                                                        ) : (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                disabled={saving || !dbReady}
                                                                onClick={() =>
                                                                    handlePromoteMemberToQuickProfile(member)
                                                                }
                                                                className="h-7 px-2 text-[11px] font-semibold border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                                                            >
                                                                <UserPlus className="w-3 h-3 mr-1" />
                                                                Hızlı Girişe Ekle
                                                            </Button>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
