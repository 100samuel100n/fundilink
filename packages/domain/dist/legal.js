"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEGAL_DOCS = exports.PRIVACY = exports.TERMS = exports.LEGAL_VERSIONS = exports.LEGAL_ENTITY = void 0;
/**
 * Terms of Service and Privacy Policy, shared by the API, the website and the mobile app so every surface shows the same text.
 *
 * BEFORE LAUNCH: fill the placeholders in LEGAL_ENTITY below and have a Kenyan advocate review both documents. This is a thorough
 * starting draft written around Kenyan law (Data Protection Act 2019, Consumer Protection Act 2012, Computer Misuse and Cybercrimes
 * Act 2018, Kenya Information and Communications Act, Business Laws, VAT Act) and how FundiLink actually works. It is not legal advice.
 * When you change the text, bump LEGAL_VERSIONS (and platform settings legal.terms_version / legal.privacy_version) so people re-accept.
 */
exports.LEGAL_ENTITY = {
    company: 'FundiLink Limited', // EDIT: registered company name
    registration: '[Company registration number]', // EDIT
    address: '[Registered office address], Nairobi, Kenya', // EDIT
    email: 'support@fundilink.app', // EDIT
    privacyEmail: 'privacy@fundilink.app', // EDIT: Data Protection contact
    dpo: '[Data Protection Officer name]', // EDIT
    odpcRegistration: '[ODPC registration number]', // EDIT
    phone: '[Support phone number]', // EDIT
    governingCourt: 'Nairobi',
};
exports.LEGAL_VERSIONS = { terms: '2026-12-01', privacy: '2026-12-01' };
const E = exports.LEGAL_ENTITY;
exports.TERMS = {
    doc: 'terms', title: 'Terms of Service', version: exports.LEGAL_VERSIONS.terms, effective: '1 December 2026',
    intro: `These Terms of Service ("Terms") are an agreement between you and ${E.company} (registration ${E.registration}), of ${E.address} ("FundiLink", "we", "us"). They govern your use of the FundiLink website, mobile apps and related services (the "Platform"). Please read them carefully. By creating an account, ticking the acceptance box, or using the Platform, you agree to them. If you do not agree, do not use the Platform.`,
    sections: [
        { id: 'about', title: '1. What FundiLink is, and is not', body: [
                'FundiLink is an online marketplace that helps people ("Customers") find, book, communicate with and pay independent skilled service providers ("Professionals"), including individuals, businesses and teams, for services such as plumbing, electrical work, cleaning, carpentry, repairs, installation and similar work in Kenya.',
                'FundiLink is a technology and payments-facilitation platform. Unless a booking expressly says otherwise, FundiLink is not the provider of the services, is not the employer, agent, partner or joint venturer of any Professional, and does not supervise, direct or control how a Professional performs work. The contract for each service is between the Customer and the Professional. FundiLink is a party only to the contract for use of the Platform and for payment handling.',
                'We verify certain information about Professionals (see section 6) and we may remove people who break our rules, but we do not guarantee the quality, safety, legality, timing or outcome of any service.'
            ] },
        { id: 'eligibility', title: '2. Who can use the Platform', body: [
                'You must be at least 18 years old and able to enter into a binding contract under Kenyan law. Businesses must be properly registered and the person registering must be authorised to bind the business.',
                'You must give accurate, current and complete information, keep it up to date, and keep your login details, one-time codes and PIN private. You are responsible for all activity on your account. Tell us immediately at ' + E.email + ' if you suspect unauthorised use.',
                'One person may hold one personal account. You may hold a Customer role and a Professional role on the same account, and Customers may switch between personal and business use (see section 4). We may refuse, suspend or close accounts that appear to be duplicates, fraudulent or created to avoid a suspension.'
            ] },
        { id: 'accounts', title: '3. Accounts, roles and verification', body: [
                'When you register you choose a role. Customers book and pay for services. Professionals offer services, accept bookings, are paid, and may need to complete verification before they appear in search or receive payouts.',
                'We may ask for identity documents, a selfie, certificates, business registration, tax details, references or a payout account in your name, and we may check them against public or third-party sources. We may repeat checks at any time. Verification badges show only that we checked the stated documents at that time. They are not a certificate of competence or a guarantee.',
                'We may send you service messages (booking updates, security codes, payment receipts, policy changes) by in-app notification, push, SMS, WhatsApp or email. These are not marketing and are necessary to run your account.'
            ] },
        { id: 'business', title: '4. Personal and business use', body: [
                'A Customer may create or join a business (organisation) profile to book services for a company, property portfolio or team. Business members have roles with different permissions and optional spend limits. The organisation, and not FundiLink, is responsible for who it invites and what they are allowed to book and approve.',
                'You can switch between your personal Customer view and a business view, and back, at any time from your profile. Bookings, receipts and invoices belong to the view in which they were made. Switching view does not delete or move past bookings.',
                'Where a booking is made for a business, the business is the Customer for that booking and is bound by these Terms.'
            ] },
        { id: 'booking', title: '5. Bookings and the service contract', body: [
                'A booking is created when a Customer requests a Professional, and is confirmed when the Professional accepts it. Some bookings are quotation-based: the Professional proposes scope, price and timing, and the booking is binding only when the Customer accepts the quotation.',
                'Prices shown before you confirm include the service amount and any travel or call-out cost the Professional has set, plus any FundiLink fee that applies to you. The breakdown you see differs by role (see section 8). You must describe the work honestly and completely, give accurate addresses and access details, and make sure the work is lawful, safe to carry out, and that you are entitled to authorise it at the property.',
                'Professionals must perform services with reasonable skill and care, with appropriate licences, insurance and tools, in line with the law and the description they gave, and must arrive at the agreed time or tell the Customer in good time if they cannot.',
                'If additional work becomes necessary, the Professional must request a revision or add-on through the Platform. Extra work is not owed unless the Customer approves it in the Platform. Work, payments or promises made outside the Platform are not protected by these Terms or by our payment holding and dispute processes.'
            ] },
        { id: 'verification', title: '6. Safety, conduct and information we show', body: [
                'Everyone must treat others with respect. You must not harass, threaten, discriminate against, or endanger anyone, make unwanted advances, or enter or leave a property in a way that creates risk. Professionals may decline or stop work they reasonably believe is unsafe. Customers should make sure someone suitable is present, secure valuables, and report anything that feels wrong.',
                'Live tracking, start PINs and in-app calling exist to improve safety and trust. You must not share a start PIN with anyone who is not entitled to it, and you must not misuse tracking information.',
                'In an emergency contact the police (999 or 112) or the relevant emergency service first, then tell us.',
                'Ratings, reviews, rankings and badges are produced from user input and our own signals. We may remove or correct content that breaks our rules or is clearly inaccurate, and we do not allow paid or fake reviews.'
            ] },
        { id: 'communication', title: '7. In-app chat and calls', body: [
                'You may message and, while a booking is confirmed or in progress, call the other party through the Platform. Calls are routed so that your real phone number is not shown to the other party. Calls may be made over the internet (VoIP) or, if that is unavailable, through a phone bridge in which we ring both people and connect them using a platform number.',
                'You must use chat and calls only for the booking concerned. We do not record the audio of calls. We keep technical records of calls (who, which booking, when, how long, success or failure) for safety, fraud prevention, billing and dispute handling. Chat messages are stored and may be reviewed by us when a report or dispute is raised or to enforce these Terms.',
                'You must not use contact details gained through the Platform to take bookings outside it in order to avoid fees, or to contact someone for any purpose unrelated to the booking.'
            ] },
        { id: 'pricing', title: '8. Prices, fees, promotions and what each side sees', body: [
                'Customer view. A Customer sees the service amount, travel and other costs, any customer service fee, any tax, any promotion taken off, and the total they pay or paid.',
                'Professional view. A Professional sees the amount for the service, any travel and other related costs, FundiLink\'s platform service fee (commission), and the total they receive. If the Customer used a promotion, the Professional is told so that a lower customer payment is understood.',
                'Platform service fee. Professionals agree to pay FundiLink a service fee on each booking at the rate shown to them for that booking or in their plan. The rate that applied when the booking was accepted stays fixed for that booking. Fees may differ by category, plan, region or promotion, and we may change fees for future bookings on reasonable notice.',
                'Promotions. FundiLink promotions (public codes, personal offers, referral rewards) are funded by FundiLink and do not reduce what a Professional earns. A promotion has its own conditions (such as a minimum spend, expiry, number of uses, or the people it was sent to). Personal promotions are valid only for the account they were issued to, cannot be sold or transferred, and may be withdrawn if abused. We may cancel promotions obtained by fraud, error or abuse.',
                'Taxes. Prices include or exclude taxes as shown. Professionals are responsible for their own tax obligations (including income tax and, if applicable, VAT). We may withhold or report amounts where the law requires it.',
                'Currency. All amounts are in Kenyan shillings (KSh) unless stated.'
            ] },
        { id: 'payments', title: '9. Payments, holding and payouts', body: [
                'Payment methods. M-Pesa is our primary payment method. We may also offer bank transfer over PesaLink and other methods. We may turn a method on or off, or set limits for it, at any time. Availability can depend on your bank or mobile operator. Mobile-money and bank providers may charge their own fees or have their own terms, which apply in addition to these Terms.',
                'Holding. For standard bookings, the Customer pays through the Platform and the money is held by our payment partner or in our client-funds arrangements until the Customer confirms the work is complete, the confirmation period ends, or a dispute is resolved. Holding money does not make FundiLink a bank, and funds held do not earn interest for you.',
                'Pay-on-site bookings. Where a booking allows direct payment, the Customer pays the Professional directly. The Professional\'s service fee is then charged to their FundiLink wallet or netted against future earnings. We may restrict this option for Professionals with unpaid fees.',
                'Bank transfers. A bank transfer payment is confirmed only when the money arrives and matches the payment reference and exact amount. A transfer that arrives with the wrong amount or reference may be held while we work out how to return or apply it. If you pay and your booking is not confirmed, contact support with your bank reference.',
                'Payouts. After a booking is completed and any hold or dispute ends, the Professional\'s earnings are paid out to the verified payout account in their name (M-Pesa or bank). The first payout account is active immediately. Changing a payout account needs a one-time code sent to the account owner, a matching account name, and a safety waiting period (currently 24 hours, during which the previous account continues to be used). We may limit how often it can be changed, and we may delay or withhold payouts to investigate fraud, comply with law, recover amounts owed, or complete verification.',
                'Wrong or failed payouts. A Professional is responsible for entering correct payout details. If money is sent to details you provided, we are not responsible for the loss, although we will make reasonable efforts to help recover it.',
                'Set-off. We may set off any amount a Professional owes us (fees, refunds, chargebacks, penalties, wallet shortfalls) against their earnings or wallet.',
                'Chargebacks and reversals. If a payment is reversed or disputed with a payment provider, we may reverse the related credit, recover it from the Professional, and suspend the account until it is resolved.'
            ] },
        { id: 'cancellation', title: '10. Cancellations, rescheduling, no-shows and refunds', body: [
                'A Customer may cancel before work starts through the Platform. Depending on timing, a cancellation fee or call-out charge may apply, which will be shown before you confirm. Cancelling before the Professional accepts or before they have travelled normally results in a full refund of money paid.',
                'If a Professional cancels or does not arrive, the Customer is refunded in full and may be offered a replacement. Repeated cancellations or no-shows by a Professional can lead to lower ranking, penalties or removal. If a Customer is not available at the agreed time, the Professional may charge a call-out fee as shown on the booking.',
                'Refunds go back to the original payment method where possible. Bank-transfer payments are refunded by bank transfer and may take longer. Refunds after work has started depend on the outcome of our review or dispute process. Nothing in these Terms limits your statutory rights as a consumer.'
            ] },
        { id: 'disputes', title: '11. Completion, problems and dispute resolution', body: [
                'The Professional marks the job as finished and the Customer confirms it. If the Customer does not respond within the confirmation period shown in the app, the job may be treated as confirmed.',
                'If something is wrong, raise it in the Platform before confirming completion and, in any case, within the period stated in the app. Provide photos and a clear description. We may ask both sides for evidence, speak to them, and decide whether to release, partly release or refund the held money. Our decision on how held money is applied is final as between FundiLink and the parties, but does not stop either party from going to court or another body.',
                'Professionals should offer a reasonable chance to correct defects. Where a Professional\'s workmanship is defective, the Customer may ask for rework or a partial or full refund through the dispute process.'
            ] },
        { id: 'liability_pros', title: '12. Professional responsibilities, licences and independence', body: [
                'Professionals are independent contractors. Nothing creates an employment, agency or partnership relationship with FundiLink. Professionals decide when and whether to work, supply their own tools, and are responsible for their own staff, insurance, licences, safety, taxes, statutory contributions (such as NSSF, SHA and similar), and compliance with the law, including any rules for their trade.',
                'A Professional who uses employees or sub-contractors remains responsible for them. Business Professionals may assign jobs to team members through the Platform and must make sure they are suitably skilled and vetted.',
                'A Professional must not misstate their qualifications, ratings or identity, must not work while impaired, and must not take payment outside the Platform for bookings found through it where the booking requires platform payment.'
            ] },
        { id: 'customer_resp', title: '13. Customer responsibilities', body: [
                'Customers must provide safe access, accurate information, and a safe working environment, and must pay the amounts due. Customers must not ask Professionals to do unlawful, unsafe or unlicensed work, and must follow safety guidance for hazards such as gas, electricity and structures: for example, switch off at the mains and keep clear rather than attempt a dangerous repair yourself.',
                'Customers are responsible for the condition of their property, for securing valuables and for any permissions needed from landlords, tenants or building managers.'
            ] },
        { id: 'equipment', title: '14. Equipment rental, deposits and projects', body: [
                'Where the Platform offers equipment rental, a separate rental contract between the owner and renter applies, with a deposit that is held and returned (less any lawful deductions for damage, loss or late return) when the equipment is returned. The renter is responsible for the equipment from collection until return.',
                'For larger projects with milestones, payment is released milestone by milestone against the criteria agreed in the quotation. Changes to scope or price must be agreed in the Platform.'
            ] },
        { id: 'referrals', title: '15. Referrals, loyalty points and rewards', body: [
                'You may invite people by sharing your referral link, or they may type your referral code when they sign up or, within the period shown in the app and before their first completed booking, add it afterwards. A reward is earned only when the person you referred completes their first qualifying job, and is given as loyalty points (or another reward we state) to both of you, in amounts shown in the app and changeable for the future.',
                'You may not refer yourself, create fake or duplicate accounts, pay or spam people to sign up, misrepresent FundiLink, or use automated means. We may withhold or reverse rewards and close accounts involved in abuse. Points have no cash value unless we say so, cannot be sold or transferred, and may expire as described in the app.'
            ] },
        { id: 'assistant', title: '16. AI help assistant and automated features', body: [
                'Parts of the Platform, including the help assistant, search understanding, job briefs, and quotation drafts, use artificial intelligence. AI output may be wrong or incomplete. It is general guidance only, and is not professional, legal, medical, safety, financial or tax advice, and it is never a diagnosis of a fault or a guarantee of price or availability. The help assistant can pass your conversation, with a short summary, to a member of our support team so you do not have to repeat yourself.',
                'We use automated processes to help rank search results, detect fraud, check payments and prioritise support. You may ask for a person to review an automated decision that significantly affects you (see our Privacy Policy).'
            ] },
        { id: 'conduct', title: '17. Acceptable use', body: [
                'You must not: break the law; give false information; impersonate anyone; use the Platform to harm, defraud or harass; post unlawful, hateful, sexually explicit or infringing content; scrape, copy or reverse-engineer the Platform; interfere with security or performance; use bots; test vulnerabilities without our written permission; launder money or move funds in ways that are not for a real booking; or help anyone else do these things.',
                'We may investigate, remove content, restrict features, hold funds, suspend or close accounts, and report matters to the police or regulators where we believe these Terms or the law have been broken.'
            ] },
        { id: 'ip', title: '18. Content and intellectual property', body: [
                'The Platform, its design, software, name and logos belong to us or our licensors. We give you a limited, personal, non-exclusive, revocable licence to use it as intended.',
                'You keep ownership of the content you post (photos, descriptions, reviews, portfolios). You give us a worldwide, royalty-free licence to host, display, reproduce and use it to run, promote and improve the Platform, including in marketing that shows professional portfolios. You confirm you have the rights to give that licence and that your content does not infringe anyone\'s rights or reveal other people\'s personal data without a lawful basis.'
            ] },
        { id: 'availability', title: '19. Availability and changes to the Platform', body: [
                'We aim to keep the Platform running but do not promise it will always be available, error-free or secure. We may change, suspend or stop features (including payment methods, calling options and promotions) for maintenance, security, legal or business reasons.',
                'Third-party services such as mobile-money operators, banks, mapping, messaging, telecoms and cloud providers are outside our control, and delays or failures in them can affect the Platform.'
            ] },
        { id: 'warranty', title: '20. Disclaimers', body: [
                'To the fullest extent permitted by law, the Platform is provided "as is" and "as available". We do not give any warranty about the conduct, qualifications or work of any user, about uninterrupted service, or about the accuracy of user-provided information. Nothing in these Terms excludes liability that cannot lawfully be excluded, including for fraud, or for death or personal injury caused by our negligence, or removes your rights under the Consumer Protection Act, 2012.'
            ] },
        { id: 'liability', title: '21. Limits on our liability', body: [
                'To the extent the law allows, FundiLink is not liable for loss, damage or injury arising from services performed by Professionals or conduct by users, or for indirect, consequential, special or punitive loss, loss of profit, revenue, data or goodwill.',
                'Where we are found liable to you despite the above, our total liability for all claims relating to a booking or event is limited to the greater of (a) the fees we received from you for that booking and (b) KSh 10,000, except where the law does not allow such a limit.'
            ] },
        { id: 'indemnity', title: '22. Indemnity', body: [
                'You agree to compensate us and our officers, employees and partners for claims, losses, penalties and reasonable legal costs arising from your breach of these Terms or the law, your content, or your acts or omissions in relation to a booking, except to the extent caused by our own wrongdoing.'
            ] },
        { id: 'suspension', title: '23. Suspension, termination and what happens to your account', body: [
                'You may close your account at any time in the app, after completing or cancelling open bookings and settling amounts owed. We may suspend or end your access immediately if we reasonably believe you have broken these Terms, put others at risk, committed fraud, or if the law requires it. We will tell you why where we can, and you may appeal by contacting support.',
                'Closing an account does not remove obligations that arose before closure. We keep some data after closure as explained in the Privacy Policy. Sections that by their nature should continue (payments, fees, liability, indemnity, disputes, governing law) continue after termination.'
            ] },
        { id: 'changes', title: '24. Changes to these Terms', body: [
                'We may update these Terms. For material changes we will give notice in the app or by email or SMS, and show the effective date. If you keep using the Platform after the effective date you accept the new Terms; if you do not, you must stop using it and may close your account. The version you accepted and the date are recorded.'
            ] },
        { id: 'law', title: '25. Governing law, disputes with us and notices', body: [
                `These Terms are governed by the laws of Kenya. Before starting a claim, please contact us at ${E.email} so we can try to resolve it informally within 30 days. If we cannot, the parties will refer the dispute to mediation and then arbitration in ${E.governingCourt} under the rules of the Nairobi Centre for International Arbitration, in English, by a single arbitrator, unless you are a consumer who prefers to use the courts or a statutory complaints body, in which case the courts of Kenya have jurisdiction. Nothing stops either party seeking urgent relief from a court.`,
                'Notices to you may be given in the app or to the email or phone number on your account. Notices to us must be sent to the address or email at the top of these Terms.'
            ] },
        { id: 'general', title: '26. General', body: [
                'These Terms, with the Privacy Policy and any in-app terms that apply to a feature, are the whole agreement between you and us about the Platform. If a part is found unenforceable the rest continues. Not enforcing a right is not a waiver of it. You may not transfer your rights under these Terms; we may transfer ours to a successor of our business. Nobody who is not a party has rights to enforce these Terms, except that our affiliates may rely on sections 20 to 22. Headings are for convenience only.',
                'Events outside our reasonable control (for example outages of telecom or payment networks, power failure, floods, strikes, government action) do not make us in breach.'
            ] },
        { id: 'contact', title: '27. Contact us', body: [`${E.company}, ${E.address}. Email: ${E.email}. Phone: ${E.phone}. You can also reach us through the help assistant in the app, which can connect you to a member of our team.`] },
    ],
};
exports.PRIVACY = {
    doc: 'privacy', title: 'Privacy Policy', version: exports.LEGAL_VERSIONS.privacy, effective: '1 December 2026',
    intro: `${E.company} ("FundiLink", "we") respects your privacy. This policy explains what personal data we collect, why, how we use, share, protect and keep it, and your rights under the Data Protection Act, 2019 of Kenya and its regulations. We are a data controller registered with the Office of the Data Protection Commissioner (ODPC), registration ${E.odpcRegistration}. Our Data Protection Officer is ${E.dpo}, reachable at ${E.privacyEmail}.`,
    sections: [
        { id: 'scope', title: '1. Who this applies to', body: ['This policy applies to everyone who uses the Platform: Customers, business users, Professionals and their team members, and visitors to our website and apps. It covers the Platform and any related services, support chats and calls. If you give us someone else\'s data (for example, a colleague you invite, or a person present at a job site), you must have a lawful reason and must tell them.'] },
        { id: 'collect', title: '2. What we collect', body: [
                'Account data: name, phone number, email, password (stored only as a one-way hash), role, language, profile photo, referral code and who referred you, notification preferences.',
                'Verification data (Professionals and some Customers): ID number and documents, selfie and liveness checks, certificates, business registration and tax details, references and the results of checks. Sensitive documents are stored securely and access is limited.',
                'Booking data: service requested, descriptions, photos and videos you upload, addresses and map location of the job, schedule, quotations, messages, ratings and reviews, disputes and evidence.',
                'Payment data: M-Pesa phone number, bank and account details for payouts (stored encrypted, shown to you only in masked form), transaction references, amounts, fees, promotions and balances, wallet and ledger records. We do not receive or store your M-Pesa PIN, card security codes or online-banking passwords: those are entered only with your mobile-money operator or bank.',
                'Location data: the address you search or enter; and, for Professionals on an active job, live location while en route and on site so the Customer can track arrival. You can control device location permission in your phone settings, but some features need it.',
                'Communications data: in-app chats, support conversations (including with our AI assistant and staff), call records (participants, booking, time, duration, outcome; not the audio), and notifications sent.',
                'Device and usage data: device type, operating system, app version, language, IP address, approximate location from IP, identifiers, crash logs, pages and features used, search terms, and security signals (such as failed logins).',
                'Information from others: payment providers (confirmation and status of payments), verification and identity-checking services, telecoms operators (SIM or number checks), referrers, and publicly available sources where permitted.'
            ] },
        { id: 'use', title: '3. Why we use your data, and our legal basis', body: [
                'To provide the Platform and perform our contract with you: create and secure your account, match you with Professionals, handle bookings, tracking, chat and calls, take payments, hold and release funds, pay out earnings, issue receipts and invoices, and provide support. (Legal basis: contract.)',
                'To keep people safe and prevent fraud: verify identity, detect fake accounts, monitor suspicious payments and payout-account changes, enforce our Terms, investigate reports and disputes. (Legal basis: legitimate interests and, where required, legal obligation.)',
                'To meet legal obligations: record keeping, tax, anti-money-laundering and fraud reporting, responding to lawful requests by courts, police or regulators. (Legal basis: legal obligation.)',
                'To improve and personalise: analyse use, fix bugs, develop features, rank search results, recommend professionals and promotions, and train and evaluate our own automated models in ways that do not expose you. (Legal basis: legitimate interests; consent where required.)',
                'To communicate: service messages (essential), and marketing or promotions about FundiLink by in-app message, push, SMS, WhatsApp or email where you have agreed or where the law allows. You can opt out of marketing at any time without affecting service messages. (Legal basis: consent / legitimate interests.)',
                'Promotions and referrals: we use your activity and, where an admin chooses to send you a personal offer, an attribute such as being new, being inactive for a while, or the area you book in, to decide who receives a promotion. We also record referral codes and who referred whom to give rewards.',
                'With your consent for anything else, which you can withdraw at any time.'
            ] },
        { id: 'ai', title: '4. AI and automated decisions', body: [
                'We use AI services to power the help assistant, understand search requests, draft job briefs and quotation outlines and summarise support chats. When you use these features the text you enter, and limited context such as the status of your recent bookings, is sent to our AI service provider for processing under contract. We design prompts so that payment credentials and identity documents are not included.',
                'We also use automated rules for fraud detection, ranking, and routing support conversations (for example, sending safety or payment problems to a person quickly). We do not make decisions with legal or similarly significant effect on you solely by automated means without a way for a person to review them. You may ask for human review by contacting support or the Data Protection Officer.'
            ] },
        { id: 'share', title: '5. Who we share data with', body: [
                'Other users, as needed for a booking: a Customer sees a Professional\'s name, photo, ratings, verified status, services and live arrival; a Professional sees the Customer\'s first name, the job description and, once the booking is confirmed, the address. Phone numbers are not shown to the other party; calls and messages go through the Platform.',
                'Service providers who process data for us under contract: payment partners (such as M-Pesa/Safaricom and banks and the PesaLink network), identity and verification services, SMS, WhatsApp, email and push providers, voice and telephony providers (such as LiveKit and Telnyx), mapping providers (such as Mapbox and Google), AI providers, cloud hosting and storage, analytics and security services. They may only use your data to provide their service to us and must protect it.',
                'Business accounts: organisation owners and managers can see bookings, spend and receipts made within their organisation.',
                'Authorities and advisers: where required by law or to protect rights, safety or property, we may disclose data to the police, regulators, courts, auditors, lawyers and insurers.',
                'Business transfers: if we are involved in a merger, financing or sale, data may be transferred to the successor, who must honour this policy.',
                'We do not sell your personal data.'
            ] },
        { id: 'transfer', title: '6. Where your data is processed', body: ['Some of our providers and servers are outside Kenya. Where we transfer personal data abroad we do so only as the Data Protection Act allows: to countries with adequate protection, under contracts with safeguards, or with your consent where required, and we keep a record of the transfers.'] },
        { id: 'retention', title: '7. How long we keep data', body: [
                'We keep data only as long as needed for the purposes above and to meet legal duties. Typical periods: account data while your account is active and for up to 7 years after closure for legal, tax and dispute reasons; financial and ledger records for at least 7 years; identity verification records for as long as you are a Professional and for a period afterwards as required by law; chat and booking history for as long as needed for disputes and safety (generally up to 3 years after the booking); call records for up to 12 months; support conversations for up to 3 years; location history of completed jobs for a short operational period and then only as part of the booking record; device and security logs for up to 12 months.',
                'When data is no longer needed we delete or anonymise it. If you ask us to delete your account we will remove or anonymise what we can, and keep only what the law or an open dispute requires.'
            ] },
        { id: 'security', title: '8. How we protect data', body: [
                'We use encryption in transit and at rest for sensitive data, hashed passwords, one-time codes for sign-in and for payout account changes, role-based access with audit logs for staff, masked display of phone numbers and bank accounts, rate limiting, fraud monitoring, and regular security reviews. A safety waiting period applies when a payout account is changed and you are alerted by SMS or email.',
                'No system is perfectly secure. Keep your phone and codes safe, never share an OTP or start PIN, and tell us immediately of any suspected misuse. If a breach is likely to harm you, we will notify you and the ODPC within the time the law requires.'
            ] },
        { id: 'rights', title: '9. Your rights', body: [
                'Under the Data Protection Act, 2019 you have the right to: be informed about how your data is used; access your data; object to processing (including for direct marketing); correct inaccurate data; ask us to delete data we no longer need or hold unlawfully; ask us to restrict processing; receive your data in a portable format; withdraw consent at any time; and not to be subject to a decision based solely on automated processing that significantly affects you.',
                `To use a right, contact ${E.privacyEmail} or use the privacy controls in the app. We may need to verify your identity, will respond within the time the law sets (generally within 30 days), and will explain if we cannot fully comply (for example, where we must keep records by law). If you are unhappy, you may complain to the Office of the Data Protection Commissioner (www.odpc.go.ke).`
            ] },
        { id: 'marketing', title: '10. Notifications, promotions and your choices', body: [
                'You can manage push, SMS, email and WhatsApp preferences in the app. Service and security messages cannot be switched off while your account is active. Promotions appear in the app and may also be sent as notifications. You can turn off promotional notifications and still use any promotion shown in the app.'
            ] },
        { id: 'calls', title: '11. Calls, recordings and number privacy', body: [
                'In-app calls are internet voice calls routed through a real-time communications provider; the other person never receives your phone number. If internet calling is unavailable we may use a phone bridge in which our telephony provider calls both of you and connects the call using a platform number. In that case your number is processed by the provider only to place the call and is not shown to the other person.',
                'We do not record call audio. We keep call logs (who, which booking, time, duration, status). Calls can start only while a booking is active between the two people.'
            ] },
        { id: 'children', title: '12. Children', body: ['The Platform is for people aged 18 and over. We do not knowingly collect data from children. If you believe a child has given us data, contact us and we will delete it.'] },
        { id: 'cookies', title: '13. Cookies and similar technologies', body: [
                'Our website uses cookies and local storage that are necessary to keep you signed in, remember preferences and keep the site secure. We may use analytics tools to understand usage; where required, we ask for your consent first. You can block cookies in your browser, but parts of the site may stop working. Our mobile apps use device identifiers and secure local storage for similar purposes.'
            ] },
        { id: 'thirdparty', title: '14. Third-party services and links', body: ['The Platform may link to or use services we do not control (for example map applications, payment portals, social sign-in such as Google). Their own privacy policies apply to what they collect. Signing in with Google shares your name and email with us so we can create your account.'] },
        { id: 'changes', title: '15. Changes to this policy', body: ['We may update this policy. We will tell you about material changes in the app, by email or by SMS before they take effect, and record the version you accepted. The latest version and its effective date are always shown at the top of this page.'] },
        { id: 'contact', title: '16. Contact', body: [`Data Protection Officer: ${E.dpo}. Email: ${E.privacyEmail}. Post: ${E.company}, ${E.address}. Supervisory authority: Office of the Data Protection Commissioner, Nairobi, Kenya (www.odpc.go.ke).`] },
    ],
};
exports.LEGAL_DOCS = { terms: exports.TERMS, privacy: exports.PRIVACY };
