/**
 * Terms of Service and Privacy Policy, shared by the API, the website and the mobile app so every surface shows the same text.
 *
 * BEFORE LAUNCH: fill the placeholders in LEGAL_ENTITY below and have a Kenyan advocate review both documents. This is a thorough
 * starting draft written around Kenyan law (Data Protection Act 2019, Consumer Protection Act 2012, Computer Misuse and Cybercrimes
 * Act 2018, Kenya Information and Communications Act, Business Laws, VAT Act) and how FundiLink actually works. It is not legal advice.
 * When you change the text, bump LEGAL_VERSIONS (and platform settings legal.terms_version / legal.privacy_version) so people re-accept.
 */
export declare const LEGAL_ENTITY: {
    company: string;
    registration: string;
    address: string;
    email: string;
    privacyEmail: string;
    dpo: string;
    odpcRegistration: string;
    phone: string;
    governingCourt: string;
};
export declare const LEGAL_VERSIONS: {
    readonly terms: "2026-12-01";
    readonly privacy: "2026-12-01";
};
export interface LegalSection {
    id: string;
    title: string;
    body: string[];
}
export interface LegalDoc {
    doc: 'terms' | 'privacy';
    title: string;
    version: string;
    effective: string;
    intro: string;
    sections: LegalSection[];
}
export declare const TERMS: LegalDoc;
export declare const PRIVACY: LegalDoc;
export declare const LEGAL_DOCS: {
    readonly terms: LegalDoc;
    readonly privacy: LegalDoc;
};
