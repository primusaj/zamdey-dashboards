import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Mail,
  MessageCircle,
  Phone,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { fetchPlatformSettings, getWhatsAppHref } from '../config';

const POLICY_SECTIONS = [
  { id: 'overview', label: '01. Business & Scope' },
  { id: 'data-collected', label: '02. Information We Collect' },
  { id: 'data-usage', label: '03. How We Use Data' },
  { id: 'location-payments', label: '04. Location & Mobile Money' },
  { id: 'sharing-retention', label: '05. Sharing & Retention' },
  { id: 'account-deletion', label: '06. Rights & Account Deletion' },
  { id: 'terms', label: '07. Terms of Service' },
  { id: 'support', label: '08. Business & Contact Info' },
];

export default function PolicyPage({ initialSection = 'overview', isAuthenticated = false, onBackToPortal }) {
  const [activeSection, setActiveSection] = useState(initialSection || 'overview');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [supportSettings, setSupportSettings] = useState(null);

  useEffect(() => {
    let mounted = true;
    fetchPlatformSettings(null, false)
      .then((data) => {
        if (mounted && data) setSupportSettings(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!initialSection) return;
    setActiveSection(initialSection);
    const el = document.getElementById(initialSection);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [initialSection]);

  const scrollToSection = (sectionId) => {
    setActiveSection(sectionId);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCopyPolicyUrl = async () => {
    const targetUrl =
      typeof window !== 'undefined' && window.location.hostname.includes('zamdey.com')
        ? `${window.location.origin}/privacy-policy`
        : 'https://zamdey.com/privacy-policy';
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setCopiedUrl(false);
    }
  };

  const handleBack = (e) => {
    if (onBackToPortal) {
      e.preventDefault();
      onBackToPortal();
    }
  };

  const supportPhone = supportSettings?.support_phone || '+237 677 67 00 27';
  const supportWhatsapp = supportSettings?.support_whatsapp || '237677670027';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased">
      {/* TOP BAR CONTRACT: 3 clean single-line zones */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={handleBack}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Zamdey
          </a>

          <nav
            aria-label="Policy sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={() => scrollToSection('data-collected')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('terms')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('account-deletion')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Account Deletion
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('support')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Contact
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href="/"
              onClick={handleBack}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <ArrowLeft size={14} />
              <span>{isAuthenticated ? 'Back to Dashboard' : 'Back to Sign In'}</span>
            </a>
          </div>
        </div>
      </header>

      {/* HERO / DOCUMENT HEADER */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-10 sm:py-14">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span>zamdey.com</span>
                <span aria-hidden="true">·</span>
                <span>Effective December 11, 2026</span>
                <span aria-hidden="true">·</span>
                <span>Privacy Policy &amp; Terms of Service</span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 normal-case [text-wrap:balance]">
                Zamdey Privacy Policy, Platform Terms &amp; Data Standards
              </h1>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                Official privacy disclosures, payment and location practices, user account deletion
                rights, and commercial operating terms for Zamdey consumer, restaurant partner, and
                delivery courier services at <span className="font-semibold text-slate-900">zamdey.com</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0 print:hidden">
              <button
                type="button"
                onClick={handleCopyPolicyUrl}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
              >
                {copiedUrl ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedUrl ? 'Copied zamdey.com/privacy-policy' : 'Copy Policy URL'}</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
              >
                <Printer size={14} />
                <span>Print / PDF</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* MAIN CONTENT WITH STICKY TOC SIDEBAR */}
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-10 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 lg:gap-12 items-start">
          {/* Desktop Sticky Table of Contents */}
          <aside className="hidden lg:block sticky top-24 bg-white border border-slate-200 rounded-xl p-4 print:hidden">
            <p className="text-xs font-semibold text-slate-900 mb-3 px-2">Contents</p>
            <nav aria-label="Document contents" className="space-y-1">
              {POLICY_SECTIONS.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    activeSection === sec.id
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </nav>
          </aside>

          {/* Policy Document Body */}
          <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-10 text-slate-700 leading-relaxed">
            {/* 01. BUSINESS & SCOPE */}
            <section id="overview" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                01. Business Overview &amp; Policy Scope
              </h2>
              <p className="text-sm sm:text-[15px]">
                Zamdey (&ldquo;Zamdey&rdquo;, &ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;)
                operates an on-demand food ordering, kitchen dispatch, and urban delivery network
                serving customers, independent restaurant partners, and independent delivery riders
                across Douala, Yaoundé, Buea, and Bamenda, Cameroon.
              </p>
              <p className="text-sm sm:text-[15px]">
                This policy governs all Zamdey digital properties, including our mobile applications
                (Zamdey Customer, Zamdey Vendor, and Zamdey Rider for iOS and Android) and our web
                operations portals hosted at <span className="font-semibold text-slate-900">zamdey.com</span>.
              </p>
            </section>

            <hr className="border-slate-100" />

            {/* 02. INFORMATION WE COLLECT */}
            <section id="data-collected" className="scroll-mt-24 space-y-4">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                02. Information We Collect
              </h2>
              <p className="text-sm sm:text-[15px]">
                We collect only the personal and operational information reasonably required to
                verify partner accounts, process food orders, route deliveries, and disburse
                earnings:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-900">Account &amp; Profile Details</h3>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Full legal name, email address, phone number, account role (Customer, Vendor, or
                    Rider), password hash, and restaurant business name and street address.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-900">Partner Identity Verification</h3>
                  <p className="text-xs sm:text-sm text-slate-600">
                    For restaurant owners and riders applying via our partner portal: national ID
                    images (front and back), driver&apos;s license (riders), and delivery vehicle type.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-900">Order &amp; Payout Records</h3>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Itemized meal orders, delivery fees, settlement balances, and Mobile Money payout
                    account details (MTN MoMo or Orange Money number and registered holder name).
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-900">Media &amp; Menu Uploads</h3>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Restaurant logos, storefront cover photos, and meal photography uploaded by
                    authorized vendors for display to customers.
                  </p>
                </div>
              </div>
            </section>

            <hr className="border-slate-100" />

            {/* 03. HOW WE USE DATA */}
            <section id="data-usage" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                03. How We Use Your Information
              </h2>
              <ul className="list-disc pl-5 space-y-2 text-sm sm:text-[15px]">
                <li>
                  <span className="font-semibold text-slate-900">Order Fulfillment &amp; Dispatch:</span>{' '}
                  Transmitting paid orders to kitchens, broadcasting pickup tasks to nearby riders,
                  and verifying handover codes.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">Identity &amp; Safety Screening:</span>{' '}
                  Reviewing partner applications and verifying national IDs and licenses prior to
                  activating merchant or courier accounts.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">Payouts &amp; Financial Accounting:</span>{' '}
                  Calculating net vendor and rider earnings and executing Mobile Money disbursements.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">Support &amp; Dispute Resolution:</span>{' '}
                  Investigating delivery delays, cancelled orders, refund requests, and customer
                  support inquiries.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">No Cross-App Ad Tracking:</span>{' '}
                  Zamdey does not track users across third-party apps or websites for targeted
                  advertising and never sells personal data to data brokers.
                </li>
              </ul>
            </section>

            <hr className="border-slate-100" />

            {/* 04. LOCATION & MOBILE MONEY */}
            <section id="location-payments" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                04. Location Permissions &amp; Payment Security
              </h2>
              <p className="text-sm sm:text-[15px]">
                <span className="font-semibold text-slate-900">Location Data:</span> Customer apps
                use location solely when you provide a delivery address or grant foreground location
                access to select nearby restaurants. Rider apps use location during active online
                shifts to match orders within your assigned operating zone and display live courier
                arrival progress to the customer and kitchen. You may disable location permissions at
                any time in iOS or Android device settings.
              </p>
              <p className="text-sm sm:text-[15px]">
                <span className="font-semibold text-slate-900">Payments &amp; Mobile Money:</span>{' '}
                Customer checkouts and partner payouts are processed through licensed payment
                gateways (including PawaPay / MTN MoMo / Orange Money). Zamdey never stores user
                Mobile Money PINs or raw payment card numbers on our servers. All network
                communications use encrypted HTTPS/TLS.
              </p>
            </section>

            <hr className="border-slate-100" />

            {/* 05. SHARING & RETENTION */}
            <section id="sharing-retention" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                05. Data Sharing, Security &amp; Retention
              </h2>
              <p className="text-sm sm:text-[15px]">
                Personal information is shared strictly on a need-to-know operational basis:
              </p>
              <ul className="list-disc pl-5 space-y-2 text-sm sm:text-[15px]">
                <li>
                  Between the customer, restaurant partner, and assigned delivery rider solely to
                  prepare and deliver an active order.
                </li>
                <li>
                  With regulated mobile payment processors to authorize payments and settle vendor
                  or rider earnings.
                </li>
                <li>
                  With cloud infrastructure providers hosting encrypted application databases and
                  media storage.
                </li>
                <li>
                  When required by applicable law, court order, or fraud investigation under the laws
                  of the Republic of Cameroon.
                </li>
              </ul>
              <p className="text-sm sm:text-[15px]">
                We retain account profiles for as long as your account remains active. Financial
                payout ledgers and completed order invoices are retained as required by applicable
                tax and commercial audit regulations, after which records are securely purged or
                anonymized.
              </p>
            </section>

            <hr className="border-slate-100" />

            {/* 06. ACCOUNT DELETION & USER RIGHTS (APPLE 5.1.1(v)) */}
            <section id="account-deletion" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                06. Your Rights &amp; Permanent Account Deletion
              </h2>
              <p className="text-sm sm:text-[15px]">
                You have the right to access, correct, export, or permanently delete your Zamdey
                account and associated personal data at any time:
              </p>
              <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm">
                <p className="font-semibold text-slate-900">How to Delete Your Account &amp; Data</p>
                <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                  <li>
                    In the mobile app, open <span className="font-medium text-slate-900">Profile &gt; Account Settings &gt; Delete Account</span>, or
                  </li>
                  <li>
                    Email <a href="mailto:privacy@zamdey.com?subject=Zamdey%20Account%20Deletion%20Request" className="text-indigo-700 font-semibold hover:underline">privacy@zamdey.com</a> or contact Partner Support via phone/WhatsApp below with your registered phone number or email.
                  </li>
                </ol>
                <p className="text-xs text-slate-500 pt-1">
                  Deletion requests are verified and permanently completed within 7 to 30 days.
                  Pending payouts must be settled before account closure, and statutory financial
                  records are retained only where legally required. Zamdey services are intended for
                  individuals aged 18 and older; we do not knowingly collect data from children.
                </p>
              </div>
            </section>

            <hr className="border-slate-100" />

            {/* 07. TERMS OF SERVICE */}
            <section id="terms" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                07. Terms of Service &amp; Partner Standards
              </h2>
              <p className="text-sm sm:text-[15px]">
                By creating a Zamdey account, submitting a vendor or rider application, or placing an
                order through Zamdey apps or <span className="font-semibold text-slate-900">zamdey.com</span>,
                you agree to the following operating terms:
              </p>
              <ul className="list-disc pl-5 space-y-2 text-sm sm:text-[15px]">
                <li>
                  <span className="font-semibold text-slate-900">Marketplace Role:</span> Restaurants
                  are independent food preparers responsible for food hygiene, allergen disclosures,
                  accurate menu pricing (in XAF), and timely kitchen readiness. Riders operate as
                  independent logistics couriers responsible for safe transit and OTP-verified
                  handover.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">Account Approval &amp; Accuracy:</span>{' '}
                  All partners must submit authentic government identification and valid Mobile
                  Money payout details. Zamdey reserves the right to suspend accounts involved in
                  fraud, falsified documents, unsafe conduct, or repeated order non-fulfillment.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">Fees, Commissions &amp; Refunds:</span>{' '}
                  Applicable platform commissions and zone delivery fees are displayed transparently
                  in each partner dashboard before settlement. Cancelled or undelivered paid orders
                  are reviewed by Zamdey Operations for full or partial customer reimbursement.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">Content Standards:</span> Vendors
                  warrant that uploaded food photos, logos, and promotions accurately represent their
                  offerings and do not infringe third-party intellectual property.
                </li>
              </ul>
            </section>

            <hr className="border-slate-100" />

            {/* 08. CONTACT & BUSINESS VERIFICATION */}
            <section id="support" className="scroll-mt-24 space-y-4">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                08. Business Contact &amp; Compliance Desk
              </h2>
              <p className="text-sm sm:text-[15px]">
                For Apple App Review inquiries, privacy requests, account deletion, or customer and
                partner support, reach our operations team directly:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <a
                  href="mailto:support@zamdey.com"
                  className="p-4 rounded-xl border border-slate-200 hover:border-indigo-300 bg-slate-50/70 transition-colors flex items-start gap-3"
                >
                  <Mail size={18} className="text-indigo-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">Email &amp; Privacy Desk</p>
                    <p className="text-xs text-slate-600 truncate mt-0.5">support@zamdey.com</p>
                    <p className="text-[11px] text-slate-500 truncate">privacy@zamdey.com</p>
                  </div>
                </a>

                <a
                  href={`tel:${supportPhone.replace(/\s+/g, '')}`}
                  className="p-4 rounded-xl border border-slate-200 hover:border-indigo-300 bg-slate-50/70 transition-colors flex items-start gap-3"
                >
                  <Phone size={18} className="text-indigo-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">Support Hotline</p>
                    <p className="text-xs text-slate-600 tabular-nums mt-0.5">{supportPhone}</p>
                    <p className="text-[11px] text-slate-500">Douala &amp; Nationwide Ops</p>
                  </div>
                </a>

                <a
                  href={getWhatsAppHref(supportWhatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="p-4 rounded-xl border border-slate-200 hover:border-emerald-300 bg-slate-50/70 transition-colors flex items-start gap-3"
                >
                  <MessageCircle size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">WhatsApp Support</p>
                    <p className="text-xs text-emerald-700 font-medium mt-0.5">Message Operations</p>
                    <p className="text-[11px] text-slate-500">Disputes &amp; Partner Help</p>
                  </div>
                </a>
              </div>

              <div className="pt-2 flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                <span>
                  Zamdey Delivery Platform · Official Domain: zamdey.com · Republic of Cameroon
                </span>
              </div>
            </section>
          </article>
        </div>
      </main>

      {/* QUIET FOOTER */}
      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>© 2026 Zamdey. All rights reserved.</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => scrollToSection('data-collected')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('terms')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Terms
            </button>
            <a
              href="/"
              onClick={handleBack}
              className="font-semibold text-indigo-700 hover:underline"
            >
              Partner Portal
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
