"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
    Lock,
    Mail,
    Loader2,
    ArrowLeft,
    UserPlus,
    ShieldCheck,
    LogIn,
    Eye,
    EyeOff,
    KeyRound,
    User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
    fetchQuickProfiles,
    QuickProfile,
    DEFAULT_QUICK_PROFILES,
    syncCurrentUserProfile,
} from "@/lib/admin";

interface AuthProps {
    onBack?: () => void;
}

type AuthMode = "profiles" | "password" | "first-setup" | "login" | "register" | "magic";

function maskEmail(rawEmail: string): string {
    const trimmed = (rawEmail || "").trim();
    const atIndex = trimmed.indexOf("@");
    if (atIndex <= 0) return "*****";

    const local = trimmed.slice(0, atIndex);
    const domain = trimmed.slice(atIndex + 1);
    const visibleLocal = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);

    const lastDot = domain.lastIndexOf(".");
    if (lastDot > 0) {
        const domainName = domain.slice(0, lastDot);
        const tld = domain.slice(lastDot);
        const visibleDomain = domainName.slice(0, 1);
        return `${visibleLocal}*****@${visibleDomain}****${tld}`;
    }

    return `${visibleLocal}*****@*****`;
}

function ProfileAvatar({
    profile,
    className,
}: {
    profile: QuickProfile;
    className?: string;
}) {
    const [imgFailed, setImgFailed] = useState(false);

    useEffect(() => {
        setImgFailed(false);
    }, [profile.avatar_url]);

    const showImage = Boolean(profile.avatar_url) && !imgFailed;

    return (
        <div
            className={cn(
                "rounded-2xl flex items-center justify-center font-bold text-white overflow-hidden",
                !showImage && (profile.color || "bg-indigo-500"),
                className
            )}
        >
            {showImage ? (
                <img
                    src={profile.avatar_url!}
                    alt={profile.name}
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                />
            ) : (
                profile.name.charAt(0).toUpperCase()
            )}
        </div>
    );
}

function PrivacyBanner({ compact = false }: { compact?: boolean }) {
    return (
        <div
            className={cn(
                "rounded-xl border border-emerald-200 bg-emerald-50/80 text-emerald-900 flex items-start gap-2.5 text-left",
                compact ? "p-3 text-xs" : "p-3.5 text-xs sm:text-sm max-w-2xl w-full shadow-xs"
            )}
        >
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
                <strong className="font-bold text-emerald-950">Veri Gizliliği Güvencesi:</strong>{" "}
                Mesai, çalışma saati ve maaş verileriniz yalnızca kendi hesabınıza özeldir. Başka hiçbir kullanıcı veya yönetici sizin mesai verilerinizi asla göremez.
            </p>
        </div>
    );
}

export default function Auth({ onBack }: AuthProps = {}) {
    const [profiles, setProfiles] = useState<QuickProfile[]>(DEFAULT_QUICK_PROFILES);
    const [profilesLoading, setProfilesLoading] = useState(true);
    const [selectedProfile, setSelectedProfile] = useState<QuickProfile | null>(null);

    const [fullName, setFullName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [mode, setMode] = useState<AuthMode>("profiles");

    useEffect(() => {
        let mounted = true;
        fetchQuickProfiles().then(({ profiles: loaded }) => {
            if (mounted) {
                setProfiles(loaded);
                setProfilesLoading(false);
            }
        });
        return () => {
            mounted = false;
        };
    }, []);

    const resetForm = () => {
        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setMessage(null);
    };

    const handleProfileClick = (profile: QuickProfile) => {
        setSelectedProfile(profile);
        setEmail(profile.email);
        setFullName(profile.name);
        resetForm();
        setMode("password");
    };

    // Password Login (both Quick Profile and Custom Email)
    const handlePasswordLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        const targetEmail = (selectedProfile ? selectedProfile.email : email).trim().toLowerCase();
        if (!targetEmail || !password) return;

        setLoading(true);
        setMessage(null);

        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email: targetEmail,
                password,
            });

            if (error) {
                if (error.message.toLowerCase().includes("email not confirmed")) {
                    setMessage({
                        type: "error",
                        text: "E-posta henüz onaylanmamış görünüyor. Yönetici e-posta onayını kapattığında doğrudan giriş yapabilirsiniz.",
                    });
                } else {
                    setMessage({
                        type: "error",
                        text: 'E-posta veya şifre hatalı. İlk defa giriş yapıyorsanız "İlk giriş / Şifre belirle" seçeneğini kullanın.',
                    });
                }
                return;
            }

            if (data.user) {
                await syncCurrentUserProfile(data.user);
            }
        } catch {
            setMessage({
                type: "error",
                text: "Giriş yapılırken bir hata oluştu. Lütfen tekrar deneyin.",
            });
        } finally {
            setLoading(false);
        }
    };

    // Fast Signup / First-Login Password Setup (No email confirmation needed)
    const handleQuickSignUp = async (e: React.FormEvent) => {
        e.preventDefault();
        const targetEmail = (selectedProfile ? selectedProfile.email : email).trim().toLowerCase();
        const targetName = (selectedProfile ? selectedProfile.name : fullName).trim() || targetEmail.split("@")[0];

        if (!targetEmail || !password) return;

        if (password.length < 6) {
            setMessage({ type: "error", text: "Şifre en az 6 karakter olmalıdır." });
            return;
        }

        if (password !== confirmPassword) {
            setMessage({ type: "error", text: "Girdiğiniz şifreler birbiriyle eşleşmiyor." });
            return;
        }

        setLoading(true);
        setMessage(null);

        try {
            const { data, error } = await supabase.auth.signUp({
                email: targetEmail,
                password,
                options: {
                    data: {
                        full_name: targetName,
                    },
                },
            });

            if (error) {
                const msg = error.message.toLowerCase();
                if (msg.includes("already registered") || msg.includes("already exists")) {
                    setMessage({
                        type: "error",
                        text: "Bu e-posta ile zaten bir şifre oluşturulmuş. Giriş ekranından şifrenizle giriş yapın veya Sihirli Link kullanın.",
                    });
                } else {
                    setMessage({
                        type: "error",
                        text: error.message || "Kayıt sırasında bir hata oluştu.",
                    });
                }
                return;
            }

            if (data.session && data.user) {
                await syncCurrentUserProfile(data.user);
                return;
            }

            // If Supabase still has "Confirm email" enabled, session won't be created immediately
            if (data.user && !data.session) {
                // Try direct sign-in just in case
                const { data: signInData } = await supabase.auth.signInWithPassword({
                    email: targetEmail,
                    password,
                });
                if (signInData?.session && signInData?.user) {
                    await syncCurrentUserProfile(signInData.user);
                    return;
                }

                setMessage({
                    type: "success",
                    text: "Hesabınız oluşturuldu! Supabase ayarlarında e-posta onayı açık olduğundan gelen kutunuzdaki onay linkine tıkladıktan sonra giriş yapabilirsiniz.",
                });
            }
        } catch {
            setMessage({
                type: "error",
                text: "Kayıt işlemi sırasında beklenmeyen bir hata oluştu.",
            });
        } finally {
            setLoading(false);
        }
    };

    // Magic Link Fallback (for forgotten passwords)
    const handleMagicLink = async (e: React.FormEvent) => {
        e.preventDefault();
        const targetEmail = (selectedProfile ? selectedProfile.email : email).trim().toLowerCase();
        if (!targetEmail) return;

        setLoading(true);
        setMessage(null);

        try {
            const { error } = await supabase.auth.signInWithOtp({
                email: targetEmail,
                options: {
                    emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
                },
            });

            if (error) throw error;

            setMessage({
                type: "success",
                text: `Tek kullanımlık giriş linki ${selectedProfile ? maskEmail(selectedProfile.email) : targetEmail} adresine gönderildi!`,
            });
        } catch (error: any) {
            setMessage({
                type: "error",
                text: error.message || "Link gönderilirken bir hata oluştu.",
            });
        } finally {
            setLoading(false);
        }
    };

    // 1. PROFILES SELECTION SCREEN
    if (mode === "profiles") {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4 py-12 animate-fade-in relative">
                {onBack && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onBack}
                        className="absolute top-6 left-6 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 font-semibold"
                    >
                        <ArrowLeft className="w-4 h-4 mr-1.5" />
                        Ana Menü
                    </Button>
                )}

                <div className="text-center mb-10 space-y-2 mt-8">
                    <h1 className="text-3xl md:text-5xl font-extrabold text-slate-900 tracking-tight">
                        Kim giriş yapıyor?
                    </h1>
                    <p className="text-sm text-slate-500">
                        Hızlı giriş yapmak için profilinizi seçin veya hemen ücretsiz üye olun.
                    </p>
                </div>

                {/* Quick Profiles Grid */}
                {profilesLoading ? (
                    <div className="py-12 flex items-center gap-2 text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                        <span className="text-sm font-medium">Profiller yükleniyor...</span>
                    </div>
                ) : (
                    <div className="flex flex-wrap items-start justify-center gap-6 md:gap-8 max-w-5xl w-full px-4">
                        {profiles.map((profile) => (
                            <button
                                key={profile.id || profile.email}
                                type="button"
                                onClick={() => handleProfileClick(profile)}
                                className="group flex flex-col items-center gap-3 w-28 md:w-36 transition-transform hover:scale-105 outline-none"
                            >
                                <ProfileAvatar
                                    profile={profile}
                                    className="w-24 h-24 md:w-32 md:h-32 text-4xl shadow-lg transition-all group-hover:ring-4 group-hover:ring-indigo-500/25 group-hover:shadow-xl"
                                />
                                <span className="text-slate-600 group-hover:text-slate-950 text-sm md:text-base font-semibold transition-colors text-center leading-snug">
                                    {profile.name}
                                </span>
                            </button>
                        ))}
                    </div>
                )}

                {/* Action Buttons */}
                <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
                    <Button
                        type="button"
                        onClick={() => {
                            setSelectedProfile(null);
                            setFullName("");
                            setEmail("");
                            resetForm();
                            setMode("register");
                        }}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-5 h-10 shadow-sm"
                    >
                        <UserPlus className="w-4 h-4 mr-2" />
                        Hızlı Üye Ol
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        className="bg-white border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-950 font-semibold px-5 h-10 shadow-2xs"
                        onClick={() => {
                            setSelectedProfile(null);
                            setEmail("");
                            resetForm();
                            setMode("login");
                        }}
                    >
                        <LogIn className="w-4 h-4 mr-2" />
                        Farklı Bir Hesapla Gir
                    </Button>
                </div>

                {/* Privacy Guarantee Banner */}
                <div className="mt-8 px-4 flex justify-center w-full">
                    <PrivacyBanner />
                </div>
            </div>
        );
    }

    // 2. QUICK PROFILE PASSWORD SCREEN
    if (mode === "password" && selectedProfile) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
                <Card className="w-full max-w-md shadow-xl border-slate-200 bg-white">
                    <CardHeader className="text-center relative">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="absolute left-4 top-4 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            onClick={() => {
                                setMode("profiles");
                                setSelectedProfile(null);
                                resetForm();
                            }}
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </Button>
                        <div className="flex justify-center mb-3 mt-2">
                            <ProfileAvatar
                                profile={selectedProfile}
                                className="w-20 h-20 text-3xl shadow-md"
                            />
                        </div>
                        <CardTitle className="text-xl font-bold text-slate-900">
                            Merhaba, {selectedProfile.name.split(" ")[0]}
                        </CardTitle>
                        <CardDescription className="text-slate-500 font-mono text-xs">
                            {maskEmail(selectedProfile.email)}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form onSubmit={handlePasswordLogin} className="space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="profile-password" className="text-slate-700 font-semibold">
                                    Şifre
                                </Label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                                    <Input
                                        id="profile-password"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Şifrenizi girin"
                                        className="pl-9 pr-10 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400 h-11"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        autoFocus
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                                        tabIndex={-1}
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            {message && (
                                <div
                                    className={cn(
                                        "p-3 rounded-lg text-sm font-medium",
                                        message.type === "success"
                                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                            : "bg-red-50 text-red-700 border border-red-200"
                                    )}
                                >
                                    {message.text}
                                </div>
                            )}

                            <Button
                                type="submit"
                                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white h-11 font-semibold"
                                disabled={loading}
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Giriş Yap"}
                            </Button>

                            <div className="flex flex-col items-center gap-2 pt-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => {
                                        resetForm();
                                        setMode("first-setup");
                                    }}
                                    className="text-sm font-semibold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-1.5"
                                >
                                    <KeyRound className="w-3.5 h-3.5" />
                                    İlk defa giriyorum / Şifre belirle
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        resetForm();
                                        setMode("magic");
                                    }}
                                    className="text-xs text-slate-500 hover:text-slate-800 hover:underline"
                                >
                                    Şifremi unuttum (Sihirli Link gönder)
                                </button>
                            </div>
                        </form>

                        <PrivacyBanner compact />
                    </CardContent>
                </Card>
            </div>
        );
    }

    // 3. FIRST-TIME PASSWORD SETUP FOR QUICK PROFILE
    if (mode === "first-setup" && selectedProfile) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
                <Card className="w-full max-w-md shadow-xl border-slate-200 bg-white">
                    <CardHeader className="text-center relative">
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="absolute left-4 top-4 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            onClick={() => {
                                resetForm();
                                setMode("password");
                            }}
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </Button>
                        <div className="flex justify-center mb-3 mt-2">
                            <ProfileAvatar
                                profile={selectedProfile}
                                className="w-16 h-16 text-2xl shadow-md"
                            />
                        </div>
                        <CardTitle className="text-xl font-bold text-slate-900">
                            İlk Giriş — Şifre Belirle
                        </CardTitle>
                        <CardDescription className="text-slate-500">
                            <strong>{selectedProfile.name}</strong> ({maskEmail(selectedProfile.email)}) için e-posta onayı olmadan hemen şifrenizi oluşturun.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form onSubmit={handleQuickSignUp} className="space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="setup-pass" className="text-slate-700 font-semibold">
                                    Yeni Şifre
                                </Label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                                    <Input
                                        id="setup-pass"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="En az 6 karakter"
                                        className="pl-9 pr-10 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400 h-11"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        minLength={6}
                                        autoFocus
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                                        tabIndex={-1}
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="setup-pass-confirm" className="text-slate-700 font-semibold">
                                    Şifre Tekrar
                                </Label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                                    <Input
                                        id="setup-pass-confirm"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Şifrenizi tekrar girin"
                                        className="pl-9 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400 h-11"
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        minLength={6}
                                        required
                                    />
                                </div>
                            </div>

                            {message && (
                                <div
                                    className={cn(
                                        "p-3 rounded-lg text-sm font-medium",
                                        message.type === "success"
                                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                            : "bg-red-50 text-red-700 border border-red-200"
                                    )}
                                >
                                    {message.text}
                                </div>
                            )}

                            <Button
                                type="submit"
                                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white h-11 font-semibold"
                                disabled={loading}
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Şifremi Belirle ve Giriş Yap"}
                            </Button>
                        </form>

                        <PrivacyBanner compact />
                    </CardContent>
                </Card>
            </div>
        );
    }

    // 4. FAST SELF-REGISTRATION SCREEN
    if (mode === "register") {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
                <Card className="w-full max-w-md shadow-xl border-slate-200 bg-white">
                    <CardHeader>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="w-8 h-8 -ml-2 mb-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            onClick={() => {
                                resetForm();
                                setMode("profiles");
                            }}
                        >
                            <ArrowLeft className="w-4 h-4" />
                        </Button>
                        <CardTitle className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                            <UserPlus className="w-5 h-5 text-indigo-600" />
                            Hızlı Üye Ol
                        </CardTitle>
                        <CardDescription className="text-slate-500">
                            E-posta onayı beklemeden şifrenizi belirleyip hemen kullanmaya başlayın.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form onSubmit={handleQuickSignUp} className="space-y-3.5">
                            <div className="space-y-1.5">
                                <Label htmlFor="reg-name" className="text-slate-700 font-semibold">
                                    Ad Soyad
                                </Label>
                                <div className="relative">
                                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                    <Input
                                        id="reg-name"
                                        type="text"
                                        placeholder="Adınız ve Soyadınız"
                                        className="pl-9 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400"
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="reg-email" className="text-slate-700 font-semibold">
                                    E-posta
                                </Label>
                                <div className="relative">
                                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                    <Input
                                        id="reg-email"
                                        type="email"
                                        placeholder="ornek@email.com"
                                        className="pl-9 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="reg-pass" className="text-slate-700 font-semibold">
                                    Şifre Belirle
                                </Label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                    <Input
                                        id="reg-pass"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="En az 6 karakter"
                                        className="pl-9 pr-10 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        minLength={6}
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                                        tabIndex={-1}
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="reg-pass-confirm" className="text-slate-700 font-semibold">
                                    Şifre Tekrar
                                </Label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                    <Input
                                        id="reg-pass-confirm"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Şifrenizi tekrar girin"
                                        className="pl-9 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400"
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        minLength={6}
                                        required
                                    />
                                </div>
                            </div>

                            {message && (
                                <div
                                    className={cn(
                                        "p-3 rounded-lg text-sm font-medium",
                                        message.type === "success"
                                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                            : "bg-red-50 text-red-700 border border-red-200"
                                    )}
                                >
                                    {message.text}
                                </div>
                            )}

                            <Button
                                type="submit"
                                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white h-11 font-semibold"
                                disabled={loading}
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Üye Ol ve Giriş Yap"}
                            </Button>

                            <div className="text-center pt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        resetForm();
                                        setMode("login");
                                    }}
                                    className="text-xs font-semibold text-indigo-600 hover:underline"
                                >
                                    Zaten hesabın var mı? Giriş yap
                                </button>
                            </div>
                        </form>

                        <PrivacyBanner compact />
                    </CardContent>
                </Card>
            </div>
        );
    }

    // 5. CUSTOM EMAIL + PASSWORD LOGIN SCREEN
    if (mode === "login") {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
                <Card className="w-full max-w-md shadow-xl border-slate-200 bg-white">
                    <CardHeader>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="w-8 h-8 -ml-2 mb-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            onClick={() => {
                                resetForm();
                                setMode("profiles");
                            }}
                        >
                            <ArrowLeft className="w-4 h-4" />
                        </Button>
                        <CardTitle className="text-2xl font-bold text-slate-900">Hesapla Giriş Yap</CardTitle>
                        <CardDescription className="text-slate-500">
                            E-posta ve şifrenizle doğrudan giriş yapın.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <form onSubmit={handlePasswordLogin} className="space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="login-email" className="text-slate-700 font-semibold">
                                    E-posta
                                </Label>
                                <div className="relative">
                                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                    <Input
                                        id="login-email"
                                        type="email"
                                        placeholder="ornek@email.com"
                                        className="pl-9 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="login-pass" className="text-slate-700 font-semibold">
                                    Şifre
                                </Label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                    <Input
                                        id="login-pass"
                                        type={showPassword ? "text" : "password"}
                                        placeholder="Şifrenizi girin"
                                        className="pl-9 pr-10 bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                                        tabIndex={-1}
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            {message && (
                                <div
                                    className={cn(
                                        "p-3 rounded-lg text-sm font-medium",
                                        message.type === "success"
                                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                            : "bg-red-50 text-red-700 border border-red-200"
                                    )}
                                >
                                    {message.text}
                                </div>
                            )}

                            <Button
                                type="submit"
                                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white h-11 font-semibold"
                                disabled={loading}
                            >
                                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Giriş Yap"}
                            </Button>

                            <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => {
                                        resetForm();
                                        setMode("register");
                                    }}
                                    className="font-semibold text-indigo-600 hover:underline"
                                >
                                    Hesabın yok mu? Hızlı Üye Ol
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        resetForm();
                                        setMode("magic");
                                    }}
                                    className="text-slate-500 hover:text-slate-800 hover:underline"
                                >
                                    Sihirli Link gönder
                                </button>
                            </div>
                        </form>

                        <PrivacyBanner compact />
                    </CardContent>
                </Card>
            </div>
        );
    }

    // 6. MAGIC LINK FALLBACK MODE
    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
            <Card className="w-full max-w-md shadow-xl border-slate-200 bg-white">
                <CardHeader>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="w-8 h-8 -ml-2 mb-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        onClick={() => {
                            resetForm();
                            setMode(selectedProfile ? "password" : "profiles");
                        }}
                    >
                        <ArrowLeft className="w-4 h-4" />
                    </Button>
                    <CardTitle className="text-2xl font-bold text-slate-900">Sihirli Link ile Giriş</CardTitle>
                    <CardDescription className="text-slate-500">
                        E-posta adresinize tek kullanımlık giriş linki gönderilecektir.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <form onSubmit={handleMagicLink} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="magic-email" className="text-slate-700 font-semibold">
                                E-posta
                            </Label>
                            <Input
                                id="magic-email"
                                type={selectedProfile ? "text" : "email"}
                                placeholder="ornek@email.com"
                                className="bg-white border-slate-300 text-slate-950 font-medium placeholder:text-slate-400"
                                value={selectedProfile ? maskEmail(selectedProfile.email) : email}
                                onChange={(e) => setEmail(e.target.value)}
                                disabled={Boolean(selectedProfile)}
                                required
                            />
                        </div>

                        {message && (
                            <div
                                className={cn(
                                    "p-3 rounded-lg text-sm font-medium",
                                    message.type === "success"
                                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                        : "bg-red-50 text-red-700 border border-red-200"
                                )}
                            >
                                {message.text}
                            </div>
                        )}

                        <Button
                            type="submit"
                            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white h-11 font-semibold"
                            disabled={loading}
                        >
                            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Giriş Linki Gönder"}
                        </Button>
                    </form>

                    <PrivacyBanner compact />
                </CardContent>
            </Card>
        </div>
    );
}
