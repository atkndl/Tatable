"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useShiftStore } from "@/lib/store";
import {
    isAdminUser,
    QuickProfile,
    RegisteredMember,
    PROFILE_COLOR_OPTIONS,
    DEFAULT_QUICK_PROFILES,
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
} from "lucide-react";
import { cn } from "@/lib/utils";

export function AdminPanel() {
    const { user } = useShiftStore();

    const [quickProfiles, setQuickProfiles] = useState<QuickProfile[]>([]);
    const [members, setMembers] = useState<RegisteredMember[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [dbReady, setDbReady] = useState(true);
    const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

    // Add New Quick Profile Form
    const [newName, setNewName] = useState("");
    const [newEmail, setNewEmail] = useState("");
    const [newColor, setNewColor] = useState("bg-indigo-500");

    // Inline Edit Quick Profile
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState("");
    const [editEmail, setEditEmail] = useState("");
    const [editColor, setEditColor] = useState("bg-indigo-500");

    // Member Search
    const [memberSearch, setMemberSearch] = useState("");

    const loadAdminData = useCallback(async () => {
        if (!isAdminUser(user?.email)) return;
        setLoading(true);
        setStatusMessage(null);

        try {
            const [qpRes, memRes] = await Promise.all([
                supabase
                    .from("quick_profiles")
                    .select("*")
                    .order("sort_order", { ascending: true })
                    .order("created_at", { ascending: true }),
                supabase
                    .from("user_profiles")
                    .select("*")
                    .order("created_at", { ascending: false }),
            ]);

            if (qpRes.error || memRes.error) {
                setDbReady(false);
                if (!qpRes.error && qpRes.data) {
                    setQuickProfiles(qpRes.data as QuickProfile[]);
                } else {
                    setQuickProfiles(DEFAULT_QUICK_PROFILES);
                }
                if (!memRes.error && memRes.data) {
                    setMembers(memRes.data as RegisteredMember[]);
                }
            } else {
                setDbReady(true);
                setQuickProfiles((qpRes.data as QuickProfile[]) || []);
                setMembers((memRes.data as RegisteredMember[]) || []);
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

    const handleAddQuickProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = newName.trim();
        const trimmedEmail = newEmail.trim().toLowerCase();
        if (!trimmedName || !trimmedEmail) return;

        setSaving(true);
        try {
            const nextOrder =
                quickProfiles.length > 0
                    ? Math.max(...quickProfiles.map((p) => p.sort_order || 0)) + 1
                    : 1;

            const { error } = await supabase.from("quick_profiles").insert({
                name: trimmedName,
                email: trimmedEmail,
                color: newColor,
                sort_order: nextOrder,
            });

            if (error) {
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
            await loadAdminData();
            showNotice("success", `${trimmedName} hızlı giriş profillerine eklendi.`);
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
        setEditingId(profile.id);
        setEditName(profile.name);
        setEditEmail(profile.email);
        setEditColor(profile.color);
    };

    const handleSaveEdit = async (id: string) => {
        const trimmedName = editName.trim();
        const trimmedEmail = editEmail.trim().toLowerCase();
        if (!trimmedName || !trimmedEmail) return;

        setSaving(true);
        try {
            const { error } = await supabase
                .from("quick_profiles")
                .update({
                    name: trimmedName,
                    email: trimmedEmail,
                    color: editColor,
                })
                .eq("id", id);

            if (error) {
                showNotice("error", `Güncellenemedi: ${error.message}`);
                return;
            }

            setEditingId(null);
            await loadAdminData();
            showNotice("success", "Profil güncellendi.");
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

    const filteredMembers = members.filter((m) => {
        const q = memberSearch.trim().toLowerCase();
        if (!q) return true;
        return (
            m.email.toLowerCase().includes(q) ||
            (m.full_name || "").toLowerCase().includes(q)
        );
    });

    const formatDate = (iso?: string | null) => {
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
    };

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
                        Giriş ekranındaki hızlı profilleri yönetin ve sisteme kayıtlı üyeleri takip edin.
                    </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    <div className="bg-white/15 backdrop-blur-xs rounded-xl px-4 py-2.5 text-center border border-white/15">
                        <div className="text-xl font-extrabold">{quickProfiles.length}</div>
                        <div className="text-[11px] text-indigo-100 font-medium">Hızlı Profil</div>
                    </div>
                    <div className="bg-white/15 backdrop-blur-xs rounded-xl px-4 py-2.5 text-center border border-white/15">
                        <div className="text-xl font-extrabold">{members.length}</div>
                        <div className="text-[11px] text-indigo-100 font-medium">Kayıtlı Üye</div>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={loadAdminData}
                        disabled={loading}
                        className="bg-white/15 border-white/30 text-white hover:bg-white/25 hover:text-white h-10 px-3"
                        title="Yenile"
                    >
                        <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
                    </Button>
                </div>
            </div>

            {/* Supabase Setup Warning if tables aren't created yet */}
            {!dbReady && !loading && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3 text-amber-900">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm space-y-1">
                        <p className="font-bold">Supabase tabloları henüz oluşturulmamış görünüyor.</p>
                        <p className="text-amber-800">
                            Hızlı profilleri kalıcı olarak ekleyip çıkarabilmek ve kayıtlı üyeleri görebilmek için{" "}
                            <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono text-xs">
                                supabase/setup_profiles_and_admin.sql
                            </code>{" "}
                            dosyasını Supabase SQL Editor&apos;de çalıştırmanız gerekir.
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

            {/* Main Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* LEFT COLUMN: Add & Manage Quick Profiles */}
                <div className="lg:col-span-5 space-y-6">
                    {/* Add Quick Profile Card */}
                    <Card className="bg-white border-slate-200 shadow-xs">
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
                                {/* Live Preview */}
                                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                                    <div
                                        className={cn(
                                            "w-12 h-12 rounded-lg flex items-center justify-center text-xl font-bold text-white shadow-sm shrink-0",
                                            newColor
                                        )}
                                    >
                                        {(newName.trim() || "?").charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-bold text-slate-900 truncate">
                                            {newName.trim() || "Profil Adı Önizleme"}
                                        </div>
                                        <div className="text-xs text-slate-500 truncate">
                                            {newEmail.trim() || "ornek@email.com"}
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
                    <Card className="bg-white border-slate-200 shadow-xs">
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
                                    return (
                                        <div
                                            key={profile.id}
                                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition-colors"
                                        >
                                            {isEditing ? (
                                                <div className="space-y-2.5">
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
                                                            onClick={() => setEditingId(null)}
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
                                                                "w-10 h-10 rounded-lg flex items-center justify-center text-base font-bold text-white shadow-xs shrink-0",
                                                                profile.color
                                                            )}
                                                        >
                                                            {profile.name.charAt(0).toUpperCase()}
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

                {/* RIGHT COLUMN: Registered Members Directory */}
                <div className="lg:col-span-7">
                    <Card className="bg-white border-slate-200 shadow-xs h-full flex flex-col">
                        <CardHeader className="pb-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                                        <Users className="w-4 h-4 text-indigo-600" />
                                        Kayıtlı Üyeler ({members.length})
                                    </CardTitle>
                                    <CardDescription className="text-xs text-slate-500 mt-0.5">
                                        Sisteme üye olan tüm kullanıcıların e-posta ve katılım bilgileri.
                                    </CardDescription>
                                </div>

                                <div className="relative w-full sm:w-56">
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

                        <CardContent className="flex-1 flex flex-col justify-between space-y-4">
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 font-bold border-b border-slate-200">
                                        <tr>
                                            <th className="px-3.5 py-2.5">Üye</th>
                                            <th className="px-3.5 py-2.5 hidden sm:table-cell">Kayıt Tarihi</th>
                                            <th className="px-3.5 py-2.5 hidden md:table-cell">Son Giriş</th>
                                            <th className="px-3.5 py-2.5 text-right">Hızlı Giriş</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {loading ? (
                                            <tr>
                                                <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                                                    Üyeler yükleniyor...
                                                </td>
                                            </tr>
                                        ) : filteredMembers.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                                                    {memberSearch
                                                        ? "Aramanızla eşleşen üye bulunamadı."
                                                        : "Henüz kayıtlı üye görünmüyor."}
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredMembers.map((member) => {
                                                const inQuickList = quickProfileEmails.has(
                                                    member.email.toLowerCase()
                                                );
                                                const displayName =
                                                    member.full_name || member.email.split("@")[0];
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
                                                            {formatDate(member.created_at)}
                                                        </td>
                                                        <td className="px-3.5 py-3 text-slate-600 hidden md:table-cell whitespace-nowrap">
                                                            {formatDate(member.last_sign_in_at)}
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

                            {/* Privacy Notice Footer */}
                            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                                <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span>
                                    <strong>Gizlilik İlkesi:</strong> Burada yalnızca temel üyelik bilgileri listelenir. Üyelerin mesai, saat ve maaş verileri satır bazlı güvenlik (RLS) ile korunur ve hiçbir yönetici tarafından görüntülenemez.
                                </span>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
