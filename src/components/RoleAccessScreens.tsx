import React from 'react';
import {
  ArrowRight,
  Building2,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import type { UserRole } from '../types/opm';
import type { UrlAccessEvaluation } from '../utils/roleAccess';

interface RoleSelectionScreenProps {
  authorizedRoles: UserRole[];
  userName: string;
  userIdentifier: string;
  onSelectRole: (role: UserRole) => void;
  onSignOut: () => Promise<void> | void;
}

export const RoleSelectionScreen: React.FC<RoleSelectionScreenProps> = ({
  authorizedRoles,
  userName,
  userIdentifier,
  onSelectRole,
  onSignOut,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const roleCards: Record<
    UserRole,
    {
      title: string;
      subtitle: string;
      icon: React.FC<{ className?: string }>;
      gradient: string;
      border: string;
      iconBg: string;
    }
  > = {
    customer: {
      title: isHi ? 'कस्टमर (Customer)' : 'Customer',
      subtitle: isHi
        ? 'उत्पाद देखें, ऑर्डर करें और अपना खाता प्रबंधित करें।'
        : 'Browse nearby shops, place orders, and manage your account.',
      icon: User,
      gradient: 'from-[#0D47A1] to-[#1E88E5]',
      border: 'border-blue-200 hover:border-blue-500',
      iconBg: 'bg-blue-50 text-[#1565C0]',
    },
    retailer: {
      title: isHi ? 'रिटेलर (Retailer)' : 'Retailer',
      subtitle: isHi
        ? 'अपनी दुकान, उत्पाद, ऑर्डर और थोक खरीद प्रबंधित करें।'
        : 'Manage your shop, products, customer orders, and stock.',
      icon: Store,
      gradient: 'from-[#2800B8] to-[#4F46E5]',
      border: 'border-indigo-200 hover:border-indigo-500',
      iconBg: 'bg-indigo-50 text-[#2800B8]',
    },
    distributor: {
      title: isHi ? 'डिस्ट्रीब्यूटर (Distributor)' : 'Distributor',
      subtitle: isHi
        ? 'थोक कैटलॉग, जिला रिटेलर और सप्लाई ऑर्डर प्रबंधित करें।'
        : 'Manage wholesale catalog, district retailers, and supply orders.',
      icon: Building2,
      gradient: 'from-[#1565C0] to-[#0D47A1]',
      border: 'border-[#CFE2FF] hover:border-[#1565C0]',
      iconBg: 'bg-[#EAF3FF] text-[#0D47A1]',
    },
    admin: {
      title: isHi ? 'एडमिन (Admin Dashboard)' : 'Admin Dashboard',
      subtitle: isHi
        ? 'KYC अनुमोदन, उपयोगकर्ता, ऑर्डर और पूरे सिस्टम का नियंत्रण।'
        : 'Approve Retailers & Distributors and oversee OPM MART.',
      icon: ShieldCheck,
      gradient: 'from-slate-900 to-slate-700',
      border: 'border-slate-300 hover:border-slate-700',
      iconBg: 'bg-slate-900 text-white',
    },
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-b from-[#EAF3FF]/70 via-white to-[#F4F6FB] flex flex-col">
      <header className="bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-display font-extrabold text-base">
          <span className="text-[#1565C0]">OPM</span>
          <span className="text-[#F97316]">MART</span>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{isHi ? 'साइन आउट' : 'Sign Out'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-8 sm:py-12 flex flex-col justify-center">
        <div className="text-center space-y-2 mb-7">
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight">
            {isHi ? 'अपना डैशबोर्ड चुनें' : 'Choose Your Dashboard'}
          </h1>
          <p className="text-sm text-slate-600 font-medium">
            {isHi
              ? `स्वागत है, ${userName}${userIdentifier ? ` (${userIdentifier})` : ''}। आप अपने एक ही खाते से बिना लॉग आउट किए मोड बदल सकते हैं।`
              : `Welcome, ${userName}${userIdentifier ? ` (${userIdentifier})` : ''}. Switch modes anytime without logging out.`}
          </p>
        </div>

        <div
          className={`grid gap-3.5 ${
            authorizedRoles.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {authorizedRoles.map((roleKey, idx) => {
            const card = roleCards[roleKey];
            const Icon = card.icon;
            return (
              <button
                key={roleKey}
                type="button"
                onClick={() => onSelectRole(roleKey)}
                className={`group text-left bg-white rounded-3xl border-2 ${card.border} p-5 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-extrabold text-slate-400 tabular-nums">
                    {idx + 1}
                  </span>
                </div>
                <div className="space-y-1">
                  <h2 className="font-display font-extrabold text-lg text-slate-900 leading-snug">
                    {card.title}
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {card.subtitle}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#1565C0] group-hover:translate-x-0.5 transition-transform">
                  <span>{isHi ? 'खोलें' : 'Open Dashboard'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
};

interface AccessDeniedViewProps {
  evaluation: UrlAccessEvaluation;
  hasMultipleModes: boolean;
  onGoHome: () => void;
  onOpenRoleSelector: () => void;
  onSignOut?: () => Promise<void> | void;
}

export const AccessDeniedView: React.FC<AccessDeniedViewProps> = ({
  evaluation,
  hasMultipleModes,
  onGoHome,
  onOpenRoleSelector,
  onSignOut,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const getMessage = () => {
    switch (evaluation.deniedReason) {
      case 'pending_retailer':
        return isHi
          ? 'आपका रिटेलर आवेदन अभी एडमिन स्वीकृति के लिए लंबित है। स्वीकृति के बाद ही रिटेलर डैशबोर्ड खुलेगा।'
          : 'Your Retailer application is pending Admin approval. You cannot access the Retailer Dashboard until approved.';
      case 'pending_distributor':
        return isHi
          ? 'आपका डिस्ट्रीब्यूटर आवेदन अभी एडमिन स्वीकृति के लिए लंबित है। स्वीकृति के बाद ही डिस्ट्रीब्यूटर डैशबोर्ड खुलेगा।'
          : 'Your Distributor application is pending Admin approval. You cannot access the Distributor Dashboard until approved.';
      case 'cross_role_retailer_only':
        return isHi
          ? 'रिटेलर खातों को डिस्ट्रीब्यूटर डैशबोर्ड की अनुमति नहीं है।'
          : 'Retailer accounts do not have permission to access the Distributor Dashboard.';
      case 'cross_role_distributor_only':
        return isHi
          ? 'डिस्ट्रीब्यूटर खातों को रिटेलर डैशबोर्ड की अनुमति नहीं है।'
          : 'Distributor accounts do not have permission to access the Retailer Dashboard.';
      default:
        return isHi
          ? 'आपके खाते को इस पेज को खोलने की अनुमति नहीं है।'
          : 'Your account is not authorized to access this dashboard.';
    }
  };

  const isPendingBusiness =
    evaluation.deniedReason === 'pending_retailer' ||
    evaluation.deniedReason === 'pending_distributor';

  return (
    <div className="min-h-[100dvh] bg-[#F4F6FB] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl border border-rose-200 shadow-lg p-7 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-rose-600">
            {isPendingBusiness
              ? isHi
                ? 'KYC स्वीकृति लंबित'
                : 'KYC Approval Pending'
              : isHi
                ? '403 · पहुंच अस्वीकृत'
                : '403 · Access Denied'}
          </p>
          <h1 className="font-display font-extrabold text-xl text-slate-900">
            {isPendingBusiness
              ? isHi
                ? 'आपका आवेदन समीक्षा में है'
                : 'Application Under Review'
              : isHi
                ? 'आप इस डैशबोर्ड को नहीं खोल सकते'
                : 'Dashboard Access Restricted'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">{getMessage()}</p>
        </div>
        <div className="space-y-2.5">
          {onSignOut && isPendingBusiness && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="w-full py-3 rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer transition-colors"
            >
              {isHi ? 'साइन आउट / दूसरे खाते से लॉगिन करें' : 'Sign Out / Switch Account'}
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome}
            className={`w-full py-3 rounded-2xl font-bold text-sm cursor-pointer transition-colors ${
              onSignOut && isPendingBusiness
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                : 'bg-[#1565C0] hover:bg-[#0D47A1] text-white'
            }`}
          >
            {isHi ? 'अपने डैशबोर्ड पर वापस जाएँ' : 'Go to My Authorized Dashboard'}
          </button>
          {hasMultipleModes && (
            <button
              type="button"
              onClick={onOpenRoleSelector}
              className="w-full py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm cursor-pointer transition-colors"
            >
              {isHi ? 'मोड चुनें' : 'Choose Authorized Mode'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
