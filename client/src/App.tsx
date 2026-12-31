import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, Outlet } from 'react-router-dom';
import { ClayToastProvider } from './components/primitives';
import { PointerMotionGuide } from './components/PointerMotionGuide';
import { AppErrorBoundary } from './components/AppErrorBoundary';
// ─── Route-level code splitting ─────────────────────────────────────────────
//
// Every page used to be imported eagerly: 221 static imports meant the whole product
// shipped as ONE 3.76 MB bundle (0.93 MB gzipped) that a phone had to download before
// anything rendered. On a mid-range device over 3G that is roughly twenty seconds of blank
// screen, and it is the single largest thing making the site feel slow on mobile.
//
// So pages load on demand. `lazy()` splits at the route, and the <Suspense> boundary in
// AnimatedAppRoutes holds the frame while a chunk arrives.
//
// The 9 non-page imports above stay eager on purpose: providers, the auth store, the API
// client and the layout shell are needed by almost every route, so splitting them would
// add a waterfall without saving anything.
const DeveloperPortalPage = lazy(() => import('./pages/DeveloperPortalPage'));
const DevelopersPage = lazy(() => import('./pages/DevelopersPage'));
const ImpactPage = lazy(() => import('./pages/ImpactPage'));
const ShariaCompliancePage = lazy(() => import('./pages/ShariaCompliancePage'));
const UniversalPaymentLinkPage = lazy(() => import('./pages/UniversalPaymentLinkPage'));
const OutreachPage = lazy(() => import('./pages/outreach/OutreachPage'));
const DeveloperDashboardPage = lazy(() => import('./pages/DeveloperDashboardPage'));
const IamConsolePage = lazy(() => import('./pages/developer/IamConsolePage'));
const SulhaCasePage = lazy(() => import('./pages/SulhaCasePage'));
const ArbiterPanelPage = lazy(() => import('./pages/ArbiterPanelPage'));
const AgentPaymentsPage = lazy(() => import('./pages/AgentPaymentsPage'));
const AgentConsolePage = lazy(() => import('./pages/AgentConsolePage'));
const AgentsLandingPage = lazy(() => import('./pages/AgentsLandingPage'));
const AgentsRegisterPage = lazy(() => import('./pages/AgentsRegisterPage'));
const VCVerifyPage = lazy(() => import('./pages/vc/VCVerifyPage'));
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage'));
const BusinessPage = lazy(() => import('./pages/BusinessPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const LedgerInvoiceNewPage = lazy(() => import('./pages/ledger/LedgerInvoiceNewPage'));
const LedgerExpenseNewPage = lazy(() => import('./pages/ledger/LedgerExpenseNewPage'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const CustomersPage = lazy(() => import('./pages/CustomersPage'));
const TransparencyPage = lazy(() => import('./pages/TransparencyPage'));
const GuaranteePage = lazy(() => import('./pages/GuaranteePage'));
const TrustVerifyPage = lazy(() => import('./pages/TrustVerifyPage'));
const TrustVerificationPage = lazy(() => import('./pages/settings/TrustVerificationPage'));
const VerifyPayoutPage = lazy(() => import('./pages/VerifyPayoutPage'));
const MilestoneDetailPage = lazy(() => import('./pages/MilestoneDetailPage'));
const LPDashboard = lazy(() => import('./pages/Operator/LPDashboard'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage'));
const OAuthConsentPage = lazy(() => import('./pages/OAuthConsentPage'));
const McpOAuthConsentPage = lazy(() => import('./pages/McpOAuthConsentPage'));
const ConsumerLayout = lazy(() => import('./pages/consumer/ConsumerLayout'));
const ConsumerHomePage = lazy(() => import('./pages/consumer/ConsumerHomePage'));
const ConsumerReleasePage = lazy(() => import('./pages/consumer/ConsumerReleasePage'));
const ConsumerPassportPage = lazy(() => import('./pages/consumer/ConsumerPassportPage'));
const ConsumerSettingsPage = lazy(() => import('./pages/consumer/ConsumerSettingsPage'));
const SandboxApp = lazy(() => import('./pages/sandbox/SandboxApp'));
const SimulatorPage = lazy(() => import('./pages/simulator/SimulatorPage'));
const PublicProposalPage = lazy(() => import('./pages/simulator/PublicProposalPage'));
const DealSimulatorPage = lazy(() => import('./pages/sandbox/DealSimulator'));
const TrustPassportPublicPage = lazy(() => import('./pages/public/TrustPassportPage'));
const MagicLinkPage = lazy(() => import('./pages/public/MagicLinkPage'));
const SalonLandingPage = lazy(() => import('./pages/public/SalonLandingPage'));
const PlaceholderPage = lazy(() => import('./pages/PlaceholderPage'));
const GigBoardPage = lazy(() => import('./pages/GigBoardPage'));
const GigDetailPage = lazy(() => import('./pages/GigDetailPage'));
const TermsPage = lazy(() => import('./pages/legal/TermsPage'));
const RiskPage = lazy(() => import('./pages/legal/RiskPage'));
const PrivacyPage = lazy(() => import('./pages/legal/PrivacyPage'));
const MerchantCompliancePage = lazy(() => import('./pages/legal/MerchantCompliancePage'));
const BackgroundCheckPage = lazy(() => import('./pages/BackgroundCheckPage'));
const AgentMarketplacePage = lazy(() => import('./pages/AgentMarketplacePage'));
const PersonalDashboardPage = lazy(() => import('./pages/me/PersonalDashboardPage'));
const PersonalPassportPage = lazy(() => import('./pages/me/PersonalPassportPage'));
const PersonalBookingsPage = lazy(() => import('./pages/me/PersonalBookingsPage'));
const PersonalRewardsPage = lazy(() => import('./pages/me/PersonalRewardsPage'));
const BookingExperience = lazy(() => import('./pages/BookingExperience'));
const ServiceProviderDirectoryPage = lazy(() => import('./pages/ServiceProviderDirectoryPage'));
const ServiceProviderDetailPage = lazy(() => import('./pages/ServiceProviderDetailPage'));
const ServiceProviderIngestPage = lazy(() => import('./pages/ServiceProviderIngestPage'));
const DietaryPassportPage = lazy(() => import('./pages/DietaryPassportPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));

const PostProjectPage = lazy(() => import('./pages/marketplace/PostProjectPage'));
const AdminRevenuePage = lazy(() => import('./pages/marketplace/AdminRevenuePage'));
const IngestionPage = lazy(() => import('./pages/admin/IngestionPage'));
const ActivationFunnelPage = lazy(() => import('./pages/admin/ActivationFunnelPage'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'));
const CompanyIntelPage = lazy(() => import('./pages/admin/CompanyIntelPage'));
const WhatsAppAdminDashboard = lazy(() => import('./pages/admin/WhatsAppAdminDashboard'));
const DemoWalkthroughPage = lazy(() => import('./pages/DemoWalkthroughPage'));
const AgentOnboardingPage = lazy(() => import('./pages/AgentOnboardingPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const ContactUsPage = lazy(() => import('./pages/ContactUsPage'));
const BusinessWorkspaceShell = lazy(() => import('./pages/business-os/BusinessWorkspaceShell'));
const PublicCustomerProfilePage = lazy(() => import('./pages/PublicCustomerProfilePage').then((m) => ({ default: m.PublicCustomerProfilePage })));
const PropertyOSPage = lazy(() => import('./pages/property/PropertyOSPage'));
const PropertyTenantsPage = lazy(() => import('./pages/property/PropertyTenantsPage'));
const PropertyTenantDetailPage = lazy(() => import('./pages/property/PropertyTenantDetailPage'));
const PropertyLeasesPage = lazy(() => import('./pages/property/PropertyLeasesPage'));
const PropertyMaintenancePage = lazy(() => import('./pages/property/PropertyMaintenancePage'));
const PropertyFinancialsPage = lazy(() => import('./pages/property/PropertyFinancialsPage'));
// FreightOS pages — DISABLED to focus on A2A and ContactOS/BookingOS
// const FreightOSPage = lazy(() => import('./pages/freight/FreightOSPage'));
// const FreightPostLoadPage = lazy(() => import('./pages/freight/FreightPostLoadPage'));
// const FreightMyLoadsPage = lazy(() => import('./pages/freight/FreightMyLoadsPage'));
// const FreightCarriersPage = lazy(() => import('./pages/freight/FreightCarriersPage'));
// const FreightRateCalculatorPage = lazy(() => import('./pages/freight/FreightRateCalculatorPage'));
const BookingOSPage = lazy(() => import('./pages/booking/BookingOSPage'));
const BookingMapPage = lazy(() => import('./pages/booking/BookingMapPage'));
const BookingFlowPage = lazy(() => import('./pages/booking/BookingFlowPage'));
const ContactOSPage = lazy(() => import('./pages/contact/ContactOSPage'));
const ContactBookingsPage = lazy(() => import('./pages/contact/BookingsPage'));
const ContactClientsPage = lazy(() => import('./pages/contact/ContactClientsPage'));
const CompaniesPage = lazy(() => import('./pages/crm/CompaniesPage').then((m) => ({ default: m.CompaniesPage })));
const AutomationPage = lazy(() => import('./pages/crm/settings/AutomationPage').then((m) => ({ default: m.AutomationPage })));
const CrmBuilderPage = lazy(() => import('./pages/crm/CrmBuilderPage').then((m) => ({ default: m.CrmBuilderPage })));
const CustomObjectPage = lazy(() => import('./pages/crm/CustomObjectPage').then((m) => ({ default: m.CustomObjectPage })));
const ChannelsSettingsPage = lazy(() => import('./pages/crm/settings/ChannelsSettingsPage').then((m) => ({ default: m.ChannelsSettingsPage })));
const PublicQuotePage = lazy(() => import('./pages/public/PublicQuotePage').then((m) => ({ default: m.PublicQuotePage })));
const TaxonomySettingsPage = lazy(() => import('./pages/crm/settings/TaxonomySettingsPage').then((m) => ({ default: m.TaxonomySettingsPage })));
const ContactClientDetailPage = lazy(() => import('./pages/contact/ContactClientDetailPage'));
const ContactDealsPage = lazy(() => import('./pages/contact/ContactDealsPage'));
const ContactArbitrationPage = lazy(() => import('./pages/contact/ContactArbitrationPage'));
const ContactDealDetailPage = lazy(() => import('./pages/contact/ContactDealDetailPage'));
const ContactActivitiesPage = lazy(() => import('./pages/crm/ContactActivitiesPage').then((m) => ({ default: m.ContactActivitiesPage })));
const ContactTasksPage = lazy(() => import('./pages/crm/ContactTasksPage').then((m) => ({ default: m.ContactTasksPage })));
const ContactTeamPage = lazy(() => import('./pages/crm/ContactTeamPage').then((m) => ({ default: m.ContactTeamPage })));
const ContactTeamMemberPage = lazy(() => import('./pages/crm/ContactTeamMemberPage').then((m) => ({ default: m.ContactTeamMemberPage })));
const ContactAnalyticsPage = lazy(() => import('./pages/crm/ContactAnalyticsPage').then((m) => ({ default: m.ContactAnalyticsPage })));
const InviteAcceptPage = lazy(() => import('./pages/auth/InviteAcceptPage').then((m) => ({ default: m.InviteAcceptPage })));
const ModulesSettingsPage = lazy(() => import('./pages/crm/settings/ModulesSettingsPage'));
const PackSettingsPage = lazy(() => import('./pages/contact/PackSettingsPage'));
const SettingsHubPage = lazy(() => import('./pages/crm/settings/SettingsHubPage').then((m) => ({ default: m.SettingsHubPage })));
const BusinessProfilePage = lazy(() => import('./pages/crm/settings/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage })));
const SalonSetupPage = lazy(() => import('./pages/contact/settings/SalonSetupPage').then((m) => ({ default: m.default })));
const SalonBillingPage = lazy(() => import('./pages/contact/settings/SalonBillingPage').then((m) => ({ default: m.default })));
const CustomFieldsPage = lazy(() => import('./pages/crm/settings/CustomFieldsPage').then((m) => ({ default: m.CustomFieldsPage })));
const PipelineSettingsPage = lazy(() => import('./pages/crm/settings/PipelineSettingsPage'));
const ServiceCatalogPage = lazy(() => import('./pages/crm/settings/ServiceCatalogPage').then((m) => ({ default: m.ServiceCatalogPage })));
const PaymentSettingsPage = lazy(() => import('./pages/crm/settings/PaymentSettingsPage').then((m) => ({ default: m.PaymentSettingsPage })));
const TrustSettingsPage = lazy(() => import('./pages/crm/settings/TrustSettingsPage').then((m) => ({ default: m.TrustSettingsPage })));
const NotificationsPage = lazy(() => import('./pages/crm/settings/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ApiKeysPage = lazy(() => import('./pages/crm/settings/ApiKeysPage').then((m) => ({ default: m.ApiKeysPage })));
const ContactSubscriptionPage = lazy(() => import('./pages/crm/settings/ContactSubscriptionPage').then((m) => ({ default: m.default })));
const WebhooksPage = lazy(() => import('./pages/crm/settings/WebhooksPage').then((m) => ({ default: m.WebhooksPage })));
const SetupWizardPage = lazy(() => import('./pages/contact/SetupWizardPage'));
const HomeServicesWorkspacePage = lazy(() => import('./pages/contact/HomeServicesWorkspacePage'));
const CoordinatorCommandSurface = lazy(() => import('./pages/coordinator/CoordinatorCommandSurface'));
const AutoRepairDashboardPage = lazy(() => import('./pages/auto-repair/AutoRepairDashboardPage'));
const CapitalOSPage = lazy(() => import('./pages/ledger/LedgerOSPage'));
const LedgerInvoicesPage = lazy(() => import('./pages/ledger/LedgerInvoicesPage'));
const InvoicesPage = lazy(() => import('./pages/crm/InvoicesPage'));
const TrustPassportTab = lazy(() => import('./pages/dashboard/TrustPassportTab'));
const TrustOSPage = lazy(() => import('./pages/trust/TrustOSPage'));
const VerificationReviewPage = lazy(() => import('./pages/VerificationReviewPage'));
const PublicBusinessProfilePage = lazy(() => import('./pages/BusinessProfilePage'));
const BusinessJoinPage = lazy(() => import('./pages/BusinessJoinPage'));
const ShortLinkBookingPage = lazy(() => import('./pages/ShortLinkBookingPage'));
// Jobs, like every other route. These two were the only pages in this file still
// imported statically, and that was load-breaking rather than merely wasteful:
// their position in the eager graph produced a cycle in which every lazy route
// chunk ended up importing the entry, and the entry statically imported the
// 290 KB `heavy` chunk of solana/leaflet/qrcode. That chunk throws
// `Cannot read properties of undefined (reading 'Buffer')` while evaluating, so
// the entire module graph failed and React never mounted on any page — a blank
// pabandi.com on which every click did nothing.
// This was the dark, 109-line page in pages/crm/. The clay one in pages/contact/ is
// the same screen done properly — client typeahead, calendar view, filters — and it
// had never been routed. Both existed; only the one nobody wanted was live.
const ContactJobsPage = lazy(() => import('./pages/contact/ContactJobsPage'));
const SalonSuitePage = lazy(() => import('./pages/contact/SalonSuitePage'));
const SalonStudioPage = lazy(() => import('./pages/contact/SalonStudioPage'));
const SalonLoginPage = lazy(() => import('./pages/contact/SalonLoginPage'));
const SalonClaimPage = lazy(() => import('./pages/contact/SalonClaimPage'));
const SalonCrudPage = lazy(() => import('./pages/contact/SalonCrudPage'));
const ShareTargetPage = lazy(() => import('./pages/public/ShareTargetPage'));
const ContactJobDetailPage = lazy(() => import('./pages/crm/ContactJobDetailPage').then((m) => ({ default: m.ContactJobDetailPage })));
const ContactInvoiceDetailPage = lazy(() => import('./pages/crm/ContactInvoiceDetailPage'));
const ContactMoneyFlowPage = lazy(() => import('./pages/contact/ContactMoneyFlowPage'));
const LedgerExpensesPage = lazy(() => import('./pages/ledger/LedgerExpensesPage'));
const LedgerAccountsPage = lazy(() => import('./pages/ledger/LedgerAccountsPage'));
const LedgerReportsPage = lazy(() => import('./pages/ledger/LedgerReportsPage'));
const ProfileEditorPage = lazy(() => import('./pages/me/ProfileEditorPage'));
const PublicProfilePage = lazy(() => import('./pages/public/PublicProfilePage'));
const FluidBookingPage = lazy(() => import('./pages/booking/FluidBookingPage'));
const BusinessVerificationPage = lazy(() => import('./pages/crm/BusinessVerificationPage'));
const QuickPostPage = lazy(() => import('./pages/crm/QuickPostPage'));
const ValuesPreferencesPage = lazy(() => import('./pages/me/ValuesPreferencesPage'));
const AgentDashboardPage = lazy(() => import('./pages/me/AgentDashboardPage'));
// These four are components rather than pages, but they are rendered on ONE route each
// and they drag in the wallet, Solana, QR and map libraries — around 100 KB gzipped that
// a CRM user never needs. They were the largest thing still in the first load after route
// splitting, so they are deferred too.
import { MotionConfig } from 'framer-motion';
import { useBusinessSettings } from './hooks/useBusinessSettings';
import PropertyOSUnavailable from './pages/property/PropertyOSUnavailable';

/**
 * Property OS is UI-only right now: its pages call /property-manager/* and
 * /property/* endpoints that the server does not implement, and there are no
 * Property/Unit/Lease/Tenant models. The routes stay behind this flag so users
 * get an explanation instead of a wall of 404s.
 */
const PROPERTY_OS_ENABLED = import.meta.env.VITE_PROPERTY_OS_ENABLED === 'true';

function PropertyOSGate({ children }: { children: React.ReactNode }) {
  if (!PROPERTY_OS_ENABLED) return <PropertyOSUnavailable />;
  return <>{children}</>;
}

function FeatureGate({ feature, children }: { feature: string; children: React.ReactNode }) {
  const { settings } = useBusinessSettings();
  const enabled = settings.enabledFeatures?.contact ?? [];
  if (!enabled.includes(feature)) {
    return <Navigate to="/contact" replace />;
  }
  return <>{children}</>;
}

import { AppShell } from './components/AppShell';
import DashboardLayout from './components/DashboardLayout';
import { BlueprintRouteGuard } from './components/BlueprintRouteGuard';
import { BusinessGuard, PersonalGuard, SalonGuard } from './components/RouteGuards';
// import SitaraApp from './sitara/SitaraApp';
import { useAuthStore } from './store/authStore';
import { hasLoggedOutFlag } from './store/authStore';
import { authService } from './services/api';
import { needsOnboarding } from './utils/accountMode';
import Layout from './components/Layout';

// import SettingsPage from './pages/SettingsPage';
// import VenueSearchPage from './pages/VenueSearchPage';
// import VenueDetailPage from './pages/VenueDetailPage';
// import BookingCheckoutPage from './pages/BookingCheckoutPage';
// import MyBookingsPage from './pages/MyBookingsPage';
// import RaastConfirmPage from './pages/RaastConfirmPage';
// import PromoterDashboardPage from './pages/PromoterDashboardPage';
// import GuestListPage from './pages/GuestListPage';
// import ShariaCompliancePage from './pages/ShariaCompliancePage';
import { LanguageProvider } from './context/LanguageContext';
import { HelmetProvider } from 'react-helmet-async';
import { useEffect } from 'react';
import { useTelegramWebApp } from './hooks/useTelegramWebApp';



// PropertyOS
// FreightOS
// BookingOS
// ContactOS
// CapitalOS

// Support

function AppShellLayout() {
  const { isAuthenticated, user } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  // Customers never see a forced profile quiz: they can book first. Only
  // business-mode accounts need a tenant before the CRM can render.
  if (needsOnboarding(user)) return <Navigate to="/onboarding" replace />;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

/**
 * Shared persistent ContactOS layout route. Keeps DashboardLayout (sidebar,
 * mobile bottom nav, CommandPalette, custom objects) mounted across every CRM
 * navigation instead of unmounting and re-animating on every click.
 */
function ContactOSLayoutRoute() {
  return (
    <BusinessGuard>
      <DashboardLayout osName="Contact OS" osIcon="C" osColor="clay">
        <Outlet />
      </DashboardLayout>
    </BusinessGuard>
  );
}

function AnimatedAppRoutes() {
  const { isAuthenticated, fetchWalletData, user } = useAuthStore();
  const location = useLocation();
  useTelegramWebApp();

  // /dashboard is not a destination of its own — it routes every signed-in user
  // into their mode-appropriate dashboard: Business → /contact, Personal → /me.
  const dashboardTarget = (user?.preferredMode === 'personal') ? '/me' : '/contact';

  useEffect(() => {
    if (isAuthenticated) {
      fetchWalletData();
    }
  }, [isAuthenticated, fetchWalletData]);

  useEffect(() => {
    // Migrate legacy local storage token. An explicit sign-out is
    // final: remove stale legacy keys instead of resurrecting them.
    const legacyToken = localStorage.getItem('pabandi_token');
    const legacyUserStr = localStorage.getItem('pabandi_user');
    if (legacyToken && !useAuthStore.getState().token) {
      if (hasLoggedOutFlag()) {
        localStorage.removeItem('pabandi_token');
        localStorage.removeItem('pabandi_user');
      } else {
        try {
          const user = legacyUserStr ? JSON.parse(legacyUserStr) : null;
          useAuthStore.setState({ token: legacyToken, user, isAuthenticated: true });
          localStorage.removeItem('pabandi_token');
          localStorage.removeItem('pabandi_user');
        } catch (e) {
          // Migration failed
        }
      }
    }

    const { token, refreshSession, logout } = useAuthStore.getState();
    if (!token) return;
    try {
      const exp = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))?.exp;
      if (exp && Date.now() >= exp * 1000) {
        // The access token is stale — it is short-lived (15m in this repo's
        // server/.env, 7d by the code default), so this fires for anyone who
        // left the tab open. This used to call logout() outright, which is why
        // a returning user's next click on ContactOS bounced them to the login
        // page: the session was destroyed before anything asked the server
        // whether it was still valid. Trade the refresh token (30d) for a new
        // access token first; only a server that refuses it ends the session.
        void refreshSession().then((ok) => {
          if (!ok) logout();
        });
      }
    } catch { /* malformed */ }
  }, []);

  // Re-read the authenticated user on boot. The token is not the profile:
  // name/business/profileType can change after login, and the cached
  // localStorage object would otherwise be used until the next action.
  useEffect(() => {
    const { token } = useAuthStore.getState();
    if (!token) return;
    let active = true;
    authService.getMe()
      .then((res) => {
        if (!active) return;
        const payload = res.data?.data ?? res.data;
        const fresh = payload?.user ?? payload;
        if (fresh?.id) useAuthStore.getState().setUser(fresh);
      })
      .catch(() => {
        // Keep the cached user rather than logging out on a transient failure;
        // protected routes re-check on 401/refresh and onboarding waits for
        // this call before redirecting.
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppErrorBoundary>
      <Suspense
        fallback={
          <div className="min-h-dvh-shell bg-[var(--cream)] flex items-center justify-center">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[var(--clay)]" />
          </div>
        }
      >
        <ClayToastProvider>
          {/* One global pointer affordance for the app: guide + button tilt. */}
          <PointerMotionGuide />
          <Routes location={location}>
        {/* Public sandbox demo, shareable interactive simulator proposal, and merchant compliance/pricing — no authentication required */}
        <Route path="/sandbox" element={<SandboxApp />} />
        <Route path="/sandbox/deal" element={<DealSimulatorPage />} />
        <Route path="/p/estimate/:simulationId" element={<PublicProposalPage />} />
        <Route path="/p/quote/:quoteRef" element={<PublicQuotePage />} />
        <Route path="/compliance" element={<MerchantCompliancePage />} />
        <Route path="/pricing" element={<MerchantCompliancePage />} />
        <Route path="/sharia-compliance" element={<ShariaCompliancePage />} />
        <Route path="/impact" element={<ImpactPage />} />
        <Route path="/developers" element={<DevelopersPage />} />
        <Route path="/developers/keys" element={<DeveloperDashboardPage />} />
        <Route path="/developers/dashboard" element={<DeveloperDashboardPage />} />
        <Route path="/pay/link/:slug" element={<UniversalPaymentLinkPage />} />
        <Route path="/l/:slug" element={<UniversalPaymentLinkPage />} />
        <Route path="/payment-links" element={<UniversalPaymentLinkPage />} />
        <Route element={<AppShellLayout />}>
            {/* /dashboard routes to the user's mode-appropriate dashboard
                (Business → /contact, Personal → /me). It is never a
                standalone page with hardcoded data. */}
            <Route path="dashboard" element={<Navigate to={dashboardTarget} replace />} />
            <Route path="profile" element={<Navigate to={user?.preferredMode === 'personal' ? '/me/profile' : '/contact/settings/profile'} replace />} />
            <Route path="settings" element={<Navigate to={user?.preferredMode === 'personal' ? '/me' : '/contact/settings'} replace />} />
            <Route path="settings/*" element={<Navigate to="/contact/settings" replace />} />
            <Route path="wallet" element={<Navigate to={`${dashboardTarget}?wallet=open`} replace />} />
            <Route path="sulha/:id" element={<SulhaCasePage />} />
            <Route path="arbiters" element={<ArbiterPanelPage />} />

          <Route path="business" element={<BusinessPage />} />
          {/* PropertyOS (formerly AbodeOS) - Property Management */}
          <Route path="property" element={<BlueprintRouteGuard required="property"><PropertyOSGate><PropertyOSPage /></PropertyOSGate></BlueprintRouteGuard>} />
          <Route path="property/tenants" element={<PropertyOSGate><PropertyTenantsPage /></PropertyOSGate>} />
          <Route path="property/tenants/:id" element={<PropertyOSGate><PropertyTenantDetailPage /></PropertyOSGate>} />
          <Route path="property/leases" element={<PropertyOSGate><PropertyLeasesPage /></PropertyOSGate>} />
          <Route path="property/maintenance" element={<PropertyOSGate><PropertyMaintenancePage /></PropertyOSGate>} />
          <Route path="property/financials" element={<PropertyOSGate><PropertyFinancialsPage /></PropertyOSGate>} />

          {/* FreightOS (formerly SafOS) - Freight & Logistics — DISABLED to focus on A2A and ContactOS/BookingOS */}
          {/* <Route path="freight" element={<FreightOSPage />} /> */}
          {/* <Route path="freight/post-load" element={<FreightPostLoadPage />} /> */}
          {/* <Route path="freight/my-loads" element={<FreightMyLoadsPage />} /> */}
          {/* <Route path="freight/carriers" element={<FreightCarriersPage />} /> */}
          {/* <Route path="freight/rates" element={<FreightRateCalculatorPage />} /> */}

          {/* BookingOS (formerly Sitara) - Booking & Discovery. */}
          <Route path="simulator" element={<SimulatorPage />} />

          <Route path="coordinator" element={<BlueprintRouteGuard required="coordinator"><BusinessGuard><CoordinatorCommandSurface /></BusinessGuard></BlueprintRouteGuard>} />
          <Route path="auto-repair" element={<BlueprintRouteGuard required="auto_repair"><BusinessGuard><AutoRepairDashboardPage /></BusinessGuard></BlueprintRouteGuard>} />
          <Route path="contact/auto-repair" element={<BlueprintRouteGuard required="auto_repair"><BusinessGuard><AutoRepairDashboardPage /></BusinessGuard></BlueprintRouteGuard>} />
          <Route path="coordinator/dispatch" element={<BlueprintRouteGuard required="coordinator"><BusinessGuard><CoordinatorCommandSurface /></BusinessGuard></BlueprintRouteGuard>} />
          <Route path="contact/coordinator" element={<BlueprintRouteGuard required="coordinator"><BusinessGuard><CoordinatorCommandSurface /></BusinessGuard></BlueprintRouteGuard>} />

          {/* Contact OS - CRM & Sales (persistent DashboardLayout across navigations) */}
          <Route element={<ContactOSLayoutRoute />}>
            <Route path="outreach" element={<OutreachPage />} />
            <Route path="contact" element={<BusinessGuard><ContactOSPage /></BusinessGuard>} />
            <Route path="contact/home-services" element={<BlueprintRouteGuard required="home_services"><BusinessGuard><HomeServicesWorkspacePage /></BusinessGuard></BlueprintRouteGuard>} />
            <Route path="contact/bookings" element={<ContactBookingsPage />} />
            <Route path="contact/clients" element={<BusinessGuard><FeatureGate feature="clients"><ContactClientsPage /></FeatureGate></BusinessGuard>} />
            <Route path="contact/companies" element={<FeatureGate feature="clients"><CompaniesPage /></FeatureGate>} />
            <Route path="contact/builder" element={<FeatureGate feature="clients"><CrmBuilderPage /></FeatureGate>} />
            <Route path="contact/objects/:objectId" element={<FeatureGate feature="clients"><CustomObjectPage /></FeatureGate>} />
            <Route path="contact/clients/:id" element={<FeatureGate feature="clients"><ContactClientDetailPage /></FeatureGate>} />
            <Route path="contact/jobs" element={<FeatureGate feature="jobs"><ContactJobsPage /></FeatureGate>} />
            <Route path="contact/jobs/:id" element={<FeatureGate feature="jobs"><ContactJobDetailPage /></FeatureGate>} />
            <Route path="contact/deals" element={<FeatureGate feature="deals"><ContactDealsPage /></FeatureGate>} />
            <Route path="contact/deals/:id" element={<FeatureGate feature="deals"><ContactDealDetailPage /></FeatureGate>} />
            <Route path="contact/activities" element={<FeatureGate feature="activities"><ContactActivitiesPage /></FeatureGate>} />
            <Route path="contact/arbitration" element={<FeatureGate feature="activities"><ContactArbitrationPage /></FeatureGate>} />
            <Route path="contact/tasks" element={<FeatureGate feature="tasks"><ContactTasksPage /></FeatureGate>} />
            <Route path="contact/team" element={<FeatureGate feature="team"><ContactTeamPage /></FeatureGate>} />
            <Route path="contact/team/:id" element={<FeatureGate feature="team"><ContactTeamMemberPage /></FeatureGate>} />
            <Route path="contact/reports" element={<ContactAnalyticsPage />} />
            <Route path="contact/invoices" element={<FeatureGate feature="invoices"><InvoicesPage /></FeatureGate>} />
            <Route path="contact/invoices/:id" element={<FeatureGate feature="invoices"><ContactInvoiceDetailPage /></FeatureGate>} />
            <Route path="contact/money-flow" element={<FeatureGate feature="invoices"><ContactMoneyFlowPage /></FeatureGate>} />
            <Route path="contact/trust-passport" element={<TrustPassportTab />} />
            <Route path="dashboard/trust-passport" element={<TrustPassportTab />} />
            <Route path="contact/settings" element={<SettingsHubPage />} />
            <Route path="contact/settings/profile" element={<BusinessProfilePage />} />
            <Route path="contact/settings/salon-setup" element={<SalonSetupPage />} />
            <Route path="contact/settings/salon-billing" element={<SalonBillingPage />} />
            <Route path="contact/settings/modules" element={<ModulesSettingsPage />} />
            <Route path="contact/settings/packs" element={<PackSettingsPage />} />
            <Route path="business-os" element={<BusinessWorkspaceShell />} />
            <Route path="contact/settings/custom-fields" element={<CustomFieldsPage />} />
            <Route path="contact/settings/pipeline" element={<PipelineSettingsPage />} />
            <Route path="contact/settings/services" element={<ServiceCatalogPage />} />
            <Route path="contact/settings/payment" element={<PaymentSettingsPage />} />
            <Route path="contact/settings/subscription" element={<ContactSubscriptionPage />} />
            <Route path="contact/settings/trust" element={<TrustSettingsPage />} />
            <Route path="contact/settings/notifications" element={<NotificationsPage />} />
            <Route path="contact/settings/api-keys" element={<ApiKeysPage />} />
            <Route path="contact/settings/automations" element={<AutomationPage />} />
            <Route path="contact/settings/channels" element={<ChannelsSettingsPage />} />
            <Route path="contact/settings/email-calendar" element={<ChannelsSettingsPage />} />
            <Route path="contact/settings/tags" element={<TaxonomySettingsPage />} />
            <Route path="contact/settings/webhooks" element={<WebhooksPage />} />
          </Route>
          <Route path="contact/setup" element={<BusinessGuard><SetupWizardPage /></BusinessGuard>} />

          {/* CapitalOS - Finance & Accounting */}
          <Route path="capital" element={<CapitalOSPage />} />
          <Route path="capital/invoices" element={<LedgerInvoicesPage />} />
          {/* The two create CTAs on the finance pages pointed here; without
              these routes the primary action on each page blanked the app. */}
          <Route path="capital/invoices/new" element={<LedgerInvoiceNewPage />} />
          <Route path="capital/expenses/new" element={<LedgerExpenseNewPage />} />
          <Route path="capital/expenses" element={<LedgerExpensesPage />} />
          <Route path="capital/accounts" element={<LedgerAccountsPage />} />
          <Route path="capital/reports" element={<LedgerReportsPage />} />

          {/* Trust OS - Reliability & ZK Reputation Engine */}
          <Route path="trust-os" element={<TrustOSPage />} />
            <Route path="verification/review" element={<VerificationReviewPage />} />
          <Route path="trust-os/*" element={<TrustOSPage />} />

          {/* Personal Mode (/me) — inside AppShellLayout so ModeToggle, ModuleSwitcher,
              Universal Balance, and UserMenu remain accessible in Personal Mode */}
          <Route path="me" element={<PersonalGuard><PersonalDashboardPage /></PersonalGuard>} />
          <Route path="me/passport" element={<PersonalGuard><PersonalPassportPage /></PersonalGuard>} />
          <Route path="me/bookings" element={<PersonalGuard><PersonalBookingsPage /></PersonalGuard>} />
          <Route path="me/rewards" element={<PersonalGuard><PersonalRewardsPage /></PersonalGuard>} />
          <Route path="me/profile" element={<PersonalGuard><ProfileEditorPage /></PersonalGuard>} />
          <Route path="me/verification" element={<PersonalGuard><BusinessVerificationPage /></PersonalGuard>} />
          <Route path="me/trust" element={<PersonalGuard><TrustVerificationPage /></PersonalGuard>} />
          <Route path="settings/trust" element={<TrustVerificationPage />} />
          <Route path="settings/verification" element={<TrustVerificationPage />} />
          <Route path="settings/payout" element={<VerifyPayoutPage />} />
          <Route path="verify-payout" element={<VerifyPayoutPage />} />
          <Route path="milestones" element={<MilestoneDetailPage />} />
          <Route path="milestones/:id" element={<MilestoneDetailPage />} />
          <Route path="gigs/:id/milestones" element={<MilestoneDetailPage />} />
          <Route path="operator/lp" element={<LPDashboard />} />
          <Route path="lp-dashboard" element={<LPDashboard />} />
          <Route path="me/quick-post" element={<PersonalGuard><QuickPostPage /></PersonalGuard>} />
          <Route path="me/values" element={<PersonalGuard><ValuesPreferencesPage /></PersonalGuard>} />
          <Route path="me/agent" element={<PersonalGuard><AgentDashboardPage /></PersonalGuard>} />
        </Route>

        {/* Redirects from old routes */}
        <Route path="abode/*" element={<Navigate to="/property" replace />} />
          <Route path="haq/*" element={<Navigate to="/property" replace />} />
          <Route path="saf/*" element={<Navigate to="/contact" replace />} />
          <Route path="sitara/*" element={<Navigate to="/booking" replace />} />
          <Route path="pipeline/*" element={<Navigate to="/contact" replace />} />
          {/* "ContactOS" is read and written as contactos in shared links, bookmarks and
              WhatsApp messages, and there was no route for it — the SPA answered with
              NotFoundPage, which is indistinguishable from the app being broken.
              `replace`, so Back from /contact cannot ping-pong between the two. */}
          <Route path="contactos" element={<Navigate to="/contact" replace />} />
          <Route path="discovery" element={<Navigate to="/booking" replace />} />
          <Route path="/ledger/*" element={<Navigate to="/capital" replace />} />

          {/* Other standalone pages (Builder, Buyer, COD, Protocol) */}
          <Route path="builder" element={<PlaceholderPage />} />
          <Route path="builder/projects/:id" element={<PlaceholderPage />} />
          <Route path="buyer" element={<PlaceholderPage />} />
          <Route path="cod" element={<PlaceholderPage />} />
          <Route path="cod/create" element={<PlaceholderPage />} />
          <Route path="cod/:id" element={<PlaceholderPage />} />
          <Route path="protocol" element={<PlaceholderPage />} />
          <Route path="protocol/staking" element={<PlaceholderPage />} />
          <Route path="protocol/escrow" element={<PlaceholderPage />} />
          <Route path="protocol/agents" element={<PlaceholderPage />} />

          {/* Landing page - standalone, no chrome */}
          <Route path="/" element={<LandingPage />} />
          {/* Public Customer Hub & Standard Personal Profile signup */}
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/customer" element={<Navigate to="/customers" replace />} />
          {/* Live On-Chain Proof of Non-Custody / TVL Transparency Page */}
          <Route path="/transparency" element={<TransparencyPage />} />
          {/* The guarantee pitch — its own document, also no chrome. Defensible
              as a sibling of "/" and not a child of Layout: it is read before
              signup, by people who have no dashboard to return to. */}
          <Route path="/guarantee" element={<GuaranteePage />} />

          {/* Checking someone's standing. Public and unauthenticated on purpose.
              A proof is only worth something to a stranger if a stranger can check it
              without first creating an account — asking someone to sign up in order to
              learn whether they are safe to work with is the exact friction the whole
              thing removes. It is deliberately NOT inside <Layout> or behind
              BusinessGuard: no chrome, no nav, nothing that implies a product tour. */}
          <Route path="/verify-trust" element={<TrustVerifyPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/signup" element={<RegisterPage />} />
          <Route path="/invite/accept" element={<InviteAcceptPage />} />
          <Route path="/agents" element={<AgentsLandingPage />} />

          {/* Customer-facing magic links: /invoice/:id, /pay/:invoiceId, /b/:id.
              These MUST stay outside AppShellLayout and Layout. An earlier version
              sat inside AppShellLayout, whose first line is
              `if (!isAuthenticated) return <Navigate to="/login">` — so a customer
              who clicked an invoice link from a business hit a sign-in wall, on a
              page that was built to be public: MagicLinkPage lives in pages/public,
              renders its own full-screen shell (no chrome needed), and reads only
              unauthenticated endpoints (/api/v1/public/magic/:id and
              /api/v1/public/invoices/:id). Verified live: both return 200 JSON with
              no Authorization header.

              The comment that used to sit here claimed these had been "moved to the
              public <Layout> group"; they had not. Top level, beside /verify-trust,
              is where this app already puts standalone public pages. Moving them INTO
              <Layout> would wrap a self-contained screen in marketing chrome. */}
          <Route path="claim/:token" element={<SalonClaimPage />} />
          <Route path="salon" element={<SalonLandingPage />} />
          <Route path="contact/salon/login" element={<SalonLoginPage />} />
          <Route path="b/:id" element={<MagicLinkPage />} />
          <Route path="pay/:invoiceId" element={<MagicLinkPage />} />
          <Route path="invoice/:id" element={<MagicLinkPage />} />

          {/* Salon studio routes are deliberately outside <Layout>/ContactOSLayoutRoute:
            they render their own pill dock, ambient light and simple/advanced
            chrome. Keeping them under the shared shell leaks escrow/wallet nav
            onto salon screens. */}
          <Route element={<SalonGuard />}>
            <Route path="contact/salon" element={<BlueprintRouteGuard required="salon"><SalonStudioPage /></BlueprintRouteGuard>} />
            <Route path="contact/salon/today" element={<BlueprintRouteGuard required="salon"><SalonSuitePage /></BlueprintRouteGuard>} />
            <Route path="contact/salon/crud" element={<BlueprintRouteGuard required="salon"><SalonCrudPage /></BlueprintRouteGuard>} />
            <Route path="contact/salon/team" element={<Navigate to="/contact/salon?view=team" replace />} />
          </Route>

          {/* ALL other routes inside Layout */}
          <Route element={<Layout />}>
            <Route path="home-old" element={<PlaceholderPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="sharia-transparency" element={<PlaceholderPage />} />
            <Route path="mudarabah" element={<PlaceholderPage />} />
            <Route path="profit" element={<PlaceholderPage />} />
            <Route path="marketplace/live-selling" element={<PlaceholderPage />} />
            {/* Post a project + instant Trust-Score matching */}
            <Route path="marketplace/post" element={<PostProjectPage />} />
            <Route path="marketplace/freelancers" element={<PlaceholderPage />} />
            <Route path="marketplace/gigs" element={<Navigate to="/gigs" replace />} />
            <Route path="marketplace/hospitality" element={<PlaceholderPage />} />
            <Route path="trust/passports" element={<TrustOSPage />} />
            <Route path="trust/deposits" element={<TrustOSPage />} />
            <Route path="trust/escrow" element={<TrustOSPage />} />

            <Route path="blog" element={<PlaceholderPage />} />
            <Route path="terms" element={<TermsPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
            <Route path="risk" element={<RiskPage />} />

            <Route path="auth/callback" element={<AuthCallbackPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="onboarding" element={<OnboardingPage />} />
            <Route path="property-manager" element={<PlaceholderPage />} />
            <Route path="sales-crm" element={<PlaceholderPage />} />
            <Route path="properties" element={<PlaceholderPage />} />
            <Route path="tenant-workflow" element={<PlaceholderPage />} />
            <Route path="ai/assistant" element={<PlaceholderPage />} />
            <Route path="property/:id" element={<PlaceholderPage />} />
            <Route path="share-target" element={<ShareTargetPage />} />
            <Route path="p/:slug" element={<PlaceholderPage />} />
            <Route path="tenant" element={<PlaceholderPage />} />
            <Route path="tenant-portal" element={<PlaceholderPage />} />
            <Route path="documents" element={<PlaceholderPage />} />
            <Route path="marketplace" element={<Navigate to="/gigs" replace />} />
            <Route path="listing/:id" element={<PlaceholderPage />} />
            <Route path="escrow" element={<PlaceholderPage />} />
            <Route path="escrow/:id" element={<PlaceholderPage />} />
            <Route path="tokenomics" element={<PlaceholderPage />} />

            <Route path="onramp" element={<PlaceholderPage />} />
            <Route path="offramp" element={<PlaceholderPage />} />
            <Route path="token" element={<PlaceholderPage />} />
            <Route path="calculator" element={<PlaceholderPage />} />
            <Route path="smart-search" element={<PlaceholderPage />} />
            <Route path="ai/chat" element={<PlaceholderPage />} />
            <Route path="ai/analyze" element={<PlaceholderPage />} />
            <Route path="ai/intelligence" element={<PlaceholderPage />} />
            <Route path="ai/market" element={<PlaceholderPage />} />
            <Route path="ai/portfolio" element={<PlaceholderPage />} />
            <Route path="ai/tenant-risk" element={<PlaceholderPage />} />
            <Route path="ai/lease-anomaly" element={<PlaceholderPage />} />
            <Route path="ai/rent-optimizer" element={<PlaceholderPage />} />
            <Route path="passport" element={<PlaceholderPage />} />
            <Route path="passport/dashboard" element={<PlaceholderPage />} />
            <Route path="passport/:sellerId" element={<PlaceholderPage />} />
            <Route path="trust/:handle" element={<TrustPassportPublicPage />} />
            <Route path="trust/:passportId" element={<TrustPassportPublicPage />} />
            <Route path="trust" element={<TrustOSPage />} />
            <Route path="trust/pulse" element={<PlaceholderPage />} />
            <Route path="trust/jury" element={<PlaceholderPage />} />
            <Route path="agent-passport" element={<PlaceholderPage />} />
            <Route path="agent-onboarding" element={<AgentOnboardingPage />} />
            <Route path="background-check" element={<BackgroundCheckPage />} />
            <Route path="background-check/:id" element={<BackgroundCheckPage />} />
            <Route path="protected-deposit" element={<PlaceholderPage />} />
            <Route path="arbitration" element={<PlaceholderPage />} />
            <Route path="safemeet" element={<PlaceholderPage />} />
            <Route path="disputes" element={<PlaceholderPage />} />
            <Route path="cashout" element={<PlaceholderPage />} />
            <Route path="payroll" element={<PlaceholderPage />} />
            <Route path="support" element={<PlaceholderPage />} />
            <Route path="support/tickets" element={<PlaceholderPage />} />
            <Route path="support/tickets/:id" element={<PlaceholderPage />} />
            <Route path="support/kb" element={<PlaceholderPage />} />
            <Route path="support/kb/:slug" element={<PlaceholderPage />} />
            <Route path="support/admin" element={<AdminRevenuePage />} />
            <Route path="economy" element={<PlaceholderPage />} />
            <Route path="revenue" element={<PlaceholderPage />} />
            <Route path="rewards" element={<PlaceholderPage />} />
            <Route path="refer" element={<PlaceholderPage />} />
            <Route path="verifier" element={<PlaceholderPage />} />
            <Route path="book" element={<PlaceholderPage />} />
            {/*
              This route used to render <PlaceholderPage />, which silently
              shadowed `book/:businessSlug` further down this same list -- React
              Router v6 ranks the two patterns identically and takes the first,
              so EVERY /book/<anything> URL rendered a placeholder and
              FluidBookingPage was never reached. DiscoveryPage.tsx:243 links to
              `/book/${business.id}`, so this was eating every real booking
              link in the app.

              BookingExperience is the id-keyed page, which is what that link
              produces, so it takes this route.
            */}
            {/* BookingOS directory & business pages - public by design. */}
            <Route path="booking" element={<BookingOSPage />} />
            <Route path="booking/map" element={<BookingMapPage />} />
            <Route path="booking/flow" element={<BookingFlowPage />} />
            <Route path="booking/flow/:id" element={<BookingExperience />} />
            <Route path="booking/flow/:businessSlug" element={<BookingExperience />} />
            <Route path="booking/:id" element={<BookingExperience />} />
            <Route path="booking/:businessSlug" element={<BookingExperience />} />
            <Route path="book/:id" element={<BookingExperience />} />
            <Route path="reservations" element={<Navigate to="/me/bookings" replace />} />
            <Route path="reservations/new" element={<Navigate to="/booking" replace />} />
            <Route path="nightlife" element={<PlaceholderPage />} />
            <Route path="promoter" element={<PlaceholderPage />} />
            <Route path="agent-dashboard" element={<Navigate to="/me/agent" replace />} />
           {/* Real agent marketplace — this placeholder previously shadowed the
               built page, and PostProjectPage links here ("View the marketplace"). */}
           <Route path="agent-marketplace" element={<AgentMarketplacePage />} />
           <Route path="agent-marketplace/agents/:slug" element={<PlaceholderPage />} />
           <Route path="agent-marketplace/projects/:projectId" element={<PlaceholderPage />} />
           {/* Service Provider Directory & Booking — revenue surface */}
           <Route path="service-providers" element={<ServiceProviderDirectoryPage />} />
           <Route path="service-providers/ingest" element={<ServiceProviderIngestPage />} />
           <Route path="service-providers/:passportId" element={<ServiceProviderDetailPage />} />
            <Route path="live-sell" element={<PlaceholderPage />} />
            <Route path="live-selling" element={<PlaceholderPage />} />
            <Route path="freelance" element={<PlaceholderPage />} />
            <Route path="storefront" element={<PlaceholderPage />} />
          <Route path="gig" element={<Navigate to="/gigs" replace />} />
          <Route path="gigs" element={<GigBoardPage />} />
          <Route path="gigs/:id" element={<GigDetailPage />} />
            <Route path="jobs/:id" element={<PlaceholderPage />} />
            <Route path="jobs" element={<PlaceholderPage />} />
            <Route path="workspace/:id" element={<PlaceholderPage />} />
            <Route path="hotels" element={<PlaceholderPage />} />
            <Route path="hospitality" element={<PlaceholderPage />} />
            <Route path="real-estate/screening/:reservationId" element={<PlaceholderPage />} />
            <Route path="business/join" element={<BusinessJoinPage />} />
            <Route path="business/join-claim" element={<BusinessJoinPage />} />
            <Route path="business/register" element={<BusinessJoinPage />} />
            <Route path="business/:id" element={<PublicBusinessProfilePage />} />
            <Route path="business/:id/book" element={<BookingExperience />} />
            <Route path="b/slug/:slug" element={<ShortLinkBookingPage />} />
            <Route path="business/activate/:id" element={<PlaceholderPage />} />
            <Route path="business/crm" element={<Navigate to="/contact" replace />} />
            <Route path="crm" element={<Navigate to="/contact" replace />} />
            <Route path="post-business" element={<PlaceholderPage />} />
            <Route path="business/settings" element={<PlaceholderPage />} />
            <Route path="business/analytics" element={<PlaceholderPage />} />
            <Route path="whatsapp" element={<WhatsAppAdminDashboard />} />
            <Route path="business/plugins" element={<WhatsAppAdminDashboard />} />
            <Route path="business/whatsapp" element={<WhatsAppAdminDashboard />} />
            <Route path="admin/whatsapp" element={<WhatsAppAdminDashboard />} />
            <Route path="admin/openwa" element={<WhatsAppAdminDashboard />} />
            <Route path="business-model" element={<PlaceholderPage />} />
            <Route path="join" element={<Navigate to="/business/join" replace />} />
            <Route path="pricing" element={<MerchantCompliancePage />} />
            <Route path="compliance" element={<MerchantCompliancePage />} />
            <Route path="checkout/:sessionId" element={<PlaceholderPage />} />
            <Route path="checkout-success" element={<PlaceholderPage />} />
            <Route path="checkout-cancel" element={<PlaceholderPage />} />
            <Route path="demo-checkout" element={<PlaceholderPage />} />
            <Route path="s/:sellerId" element={<PlaceholderPage />} />
            <Route path="t/pay/:sellerId" element={<PlaceholderPage />} />
            <Route path="web3" element={<PlaceholderPage />} />
            <Route path="lp-terminal" element={<PlaceholderPage />} />
            <Route path="solana-escrow" element={<PlaceholderPage />} />
            <Route path="solana-escrow/:id" element={<PlaceholderPage />} />
            <Route path="airdrop" element={<PlaceholderPage />} />
            <Route path="payment-test" element={<PlaceholderPage />} />
            <Route path="fiat/:reference" element={<PlaceholderPage />} />
            <Route path="fiat" element={<PlaceholderPage />} />
            <Route path="rent-roll" element={<PlaceholderPage />} />
            <Route path="leases" element={<PlaceholderPage />} />
            <Route path="maintenance" element={<PlaceholderPage />} />
            <Route path="applications" element={<PlaceholderPage />} />
            <Route path="profiles" element={<PlaceholderPage />} />
            <Route path="profiles/category/:category" element={<PlaceholderPage />} />
            <Route path="profiles/:id" element={<PlaceholderPage />} />
            <Route path="technology" element={<PlaceholderPage />} />
            <Route path="contact-us" element={<ContactUsPage />} />
            <Route path="forgot-password" element={<PlaceholderPage />} />
            <Route path="reset-password/:token" element={<PlaceholderPage />} />

            {/* Developer / agent portal inside Layout */}
            <Route path="developer-portal" element={<DeveloperPortalPage />} />
            <Route path="developer/iam" element={<IamConsolePage />} />
            <Route path="developers/iam" element={<IamConsolePage />} />
            <Route path="iam" element={<Navigate to="/developer/iam" replace />} />
            <Route path="agent-payments" element={<AgentPaymentsPage />} />
            <Route path="agents" element={<AgentsLandingPage />} />
            <Route path="agents/console" element={<AgentConsolePage />} />
            <Route path="agents/register" element={<AgentsRegisterPage />} />
            <Route path="verify" element={<VCVerifyPage />} />
            <Route path="vc/verify" element={<VCVerifyPage />} />
            <Route path="integrations" element={<IntegrationsPage />} />
            <Route path="developers/integrations" element={<IntegrationsPage />} />
            <Route path="agents/payments" element={<AgentPaymentsPage />} />
            <Route path="developer" element={<Navigate to="/developers" replace />} />

            <Route path="partners" element={<ContactUsPage />} />
            <Route path="grants" element={<PlaceholderPage />} />
            <Route path="promo" element={<PlaceholderPage />} />
            <Route path="promotions" element={<PlaceholderPage />} />
            <Route path="daraz-scanner" element={<PlaceholderPage />} />
            <Route path="u/:username" element={<PublicProfilePage />} />
            {/* FluidBookingPage is slug-keyed, so it cannot share the two-segment
                `book/:id` pattern -- whichever is registered first wins and the
                other never renders. Given its own three-segment path so both
                booking flows are reachable. */}
            <Route path="book/slug/:businessSlug" element={<FluidBookingPage />} />
            <Route path="user/:id" element={<PublicCustomerProfilePage />} />
            <Route path="verify-email" element={<VerifyEmailPage />} />
            <Route path="passport/dietary" element={<DietaryPassportPage />} />
            <Route path="demo" element={<DemoWalkthroughPage />} />
            <Route path="notifications" element={<Navigate to="/contact/settings/notifications" replace />} />
            <Route path="try" element={<Navigate to="/demo" replace />} />
            <Route path="oauth/authorize" element={<OAuthConsentPage />} />
            <Route path="oauth/consent" element={<McpOAuthConsentPage />} />
            <Route path="partners/dashboard" element={<PlaceholderPage />} />
            <Route path="partners/marketplace" element={<PlaceholderPage />} />
            <Route path="sale/:id" element={<PlaceholderPage />} />
            <Route path="waitlist" element={<PlaceholderPage />} />
            <Route path="r/:code" element={<PlaceholderPage />} />
            <Route path="city/:slug" element={<PlaceholderPage />} />
            {/* AdminDashboardPage existed but was never routed, so the
                /admin/dashboard links inside the admin pages 404'd. */}
            <Route path="admin" element={<AdminDashboardPage />} />
            <Route path="admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="admin/ingest" element={<IngestionPage />} />
            <Route path="admin/funnel" element={<ActivationFunnelPage />} />
            <Route path="admin/company-intel" element={<CompanyIntelPage />} />
            <Route path="admin/setup" element={<PlaceholderPage />} />
          </Route>

          {/* Consumer mobile app — standalone mobile shell, no B2B sidebar */}
            <Route path="app" element={<ConsumerLayout />}>
              <Route index element={<ConsumerHomePage />} />
              <Route path="release/:id" element={<ConsumerReleasePage />} />
              <Route path="passport" element={<ConsumerPassportPage />} />
              <Route path="settings" element={<ConsumerSettingsPage />} />
            </Route>

        {/* Catch-all. Must stay last: React Router matches in declaration order,
            so anything above it keeps priority. Without this, an unmatched path
            renders a blank page — and a blank page has no visible way back, so
            a bad link strands the user on browser Back. */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </ClayToastProvider>
      </Suspense>
    </AppErrorBoundary>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <HelmetProvider>
        <LanguageProvider>
          <AnimatedAppRoutes />
        </LanguageProvider>
      </HelmetProvider>
    </MotionConfig>
  );
}

export default App;
