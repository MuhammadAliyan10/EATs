import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { legalDocuments } from "../lib/legal/documents";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("all six legal documents have unique routes and visible draft/version metadata", () => {
  assert.equal(legalDocuments.length, 6);
  assert.deepEqual(new Set(legalDocuments.map(({ slug }) => slug)), new Set(["terms", "privacy", "cookies", "refunds-cancellations", "restaurant-terms", "community-guidelines"]));
  assert.equal(new Set(legalDocuments.map(({ slug }) => slug)).size, 6);
  for (const document of legalDocuments) {
    assert.ok(document.sections.length > 0, `${document.slug} has sections`);
    assert.ok(document.sections.every((section) => section.paragraphs?.length || section.bullets?.length));
    assert.equal(document.status, "draft");
    assert.equal(document.effectiveDate, null);
    assert.match(document.version, /^\d+\.\d+-draft$/);
  }
});

test("legal center, policy pages, and landing footer link every legal route and public support email", () => {
  const center = source("../app/(storefront)/legal/page.tsx");
  const documentPage = source("../app/(storefront)/legal/[slug]/page.tsx");
  const footer = source("../components/landing/LandingMarketingSections.tsx");
  const storefrontLayout = source("../app/(storefront)/layout.tsx");
  assert.ok(center.includes("`/legal/${document.slug}`"));
  assert.ok(footer.includes("`/legal/${document.slug}`"));
  assert.ok(!storefrontLayout.includes("StorefrontLegalLinks"));
  assert.ok(documentPage.includes("generateStaticParams"));
  assert.ok(documentPage.includes("legalDocumentBySlug[slug]"));
  for (const page of [center, documentPage, footer]) assert.ok(page.includes("aliyannadeem10@gmail.com"));
  assert.ok(documentPage.includes("← Legal Center"));
  assert.ok(center.includes("← Back to Eats"));
});

test("signup and checkout expose the correct legal links without accepting unpublished drafts", () => {
  const signup = source("../app/(storefront)/account/signup/page.tsx");
  const checkout = source("../components/features/storefront/checkout-client.tsx");
  const signupAction = source("../server/actions/customer-auth.ts");
  const checkoutAction = source("../server/actions/checkout.ts");
  assert.ok(signup.includes("/legal/terms") && signup.includes("/legal/privacy"));
  assert.ok(checkout.includes("/legal/terms") && checkout.includes("/legal/privacy") && checkout.includes("/legal/refunds-cancellations"));
  assert.ok(signupAction.includes("getPublishedAcceptanceKeys(\"customer_signup\")"));
  assert.ok(checkoutAction.includes("getPublishedAcceptanceKeys(\"checkout\")"));
});

test("restaurant partner acceptance is tenant-derived, versioned, and gates first commercial activation", () => {
  const acceptanceAction = source("../server/actions/legal-acceptance.ts");
  const billingAction = source("../server/actions/super-admin/billing.ts");
  const adminPage = source("../app/admin/accounts/restaurant/page.tsx");
  const superAdminPage = source("../app/super-admin/restaurants/[restaurantId]/page.tsx");
  assert.match(acceptanceAction, /session\.role !== "admin" \|\| !session\.restaurantId/);
  assert.ok(acceptanceAction.includes("restaurantId: session.restaurantId"));
  assert.ok(acceptanceAction.includes("acceptedByUserId: session.id"));
  assert.ok(adminPage.includes("RestaurantTermsAcceptanceCard"));
  assert.ok(superAdminPage.includes("getSuperAdminRestaurantPartnerTermsAcceptance"));
  assert.ok(billingAction.includes("must accept the current Restaurant Partner Terms before subscription activation"));
  assert.ok(billingAction.includes("legalDocumentHash(partnerTerms)"));
});

test("legal acceptance rows are append-only evidence with content hashes and database timestamps", () => {
  const schema = source("../database/schema.ts");
  const acceptance = source("../lib/legal/acceptance.ts");
  assert.match(schema, /legal_acceptances_subject_document_uq/);
  assert.match(schema, /legal_acceptances_sha256_check/);
  assert.match(schema, /acceptedAt: timestamp\("accepted_at".*defaultNow\(\)/);
  assert.ok(acceptance.includes("createHash(\"sha256\")"));
  assert.ok(acceptance.includes("onConflictDoNothing()"));
  assert.doesNotMatch(acceptance, /acceptedAt\s*:/);
});

test("analytics consent is independent and collection is blocked until affirmative consent", () => {
  const analytics = source("../lib/analytics/client.ts");
  const runtime = source("../components/storefront/analytics/AnalyticsRuntime.tsx");
  assert.match(analytics, /const consentRequired = true/);
  assert.match(analytics, /return localStorage\.getItem\(CONSENT_KEY\) === "granted"/);
  assert.ok(runtime.includes("Essential only"));
  assert.ok(runtime.includes("Allow analytics"));
});

test("WhatsApp marketing is separately opted in, tenant-scoped, and suppressed after STOP", () => {
  const checkoutValidation = source("../lib/validations/checkout.ts");
  const checkoutUi = source("../components/features/storefront/checkout-client.tsx");
  const checkoutAction = source("../server/actions/checkout.ts");
  const broadcastAction = source("../server/actions/outbox.ts");
  const whatsappProcessor = source("../lib/whatsapp/processor.ts");
  assert.match(checkoutValidation, /marketingOptIn: z\.boolean\(\)\.default\(false\)/);
  assert.match(checkoutUi, /Optional: Send me occasional offers from this restaurant on WhatsApp/);
  assert.ok(checkoutAction.includes("if (customer.marketingOptIn)"));
  assert.ok(broadcastAction.includes("eq(whatsappMarketingPreferences.optedIn, true)"));
  assert.doesNotMatch(broadcastAction, /from\(orders\)|from\(users\)/);
  assert.match(whatsappProcessor, /eq\(whatsappMarketingPreferences\.phone, marketingPhone\)/);
  assert.match(whatsappProcessor, /optedIn: false, optedOutAt/);
});
