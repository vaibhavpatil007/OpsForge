import { Markdown } from "@/components/Markdown";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "Privacy policy" };

const body = `
# Privacy policy

> **Template – review before production use.** This text describes what the OpsForge software stores. The operator of each deployment is responsible for publishing a legally reviewed policy for their jurisdiction.

## What we store
- **Account data:** email address, display name, a salted password hash (bcrypt). Passwords are never stored in plain text.
- **Learning data:** lab sessions, validation results, progress, notes, bookmarks, interview answers and achievements.
- **Lab environments:** files and containers you create exist only inside your isolated environment and are destroyed when the session ends or expires.
- **AI assistant (if enabled by the operator):** messages you send, and lab context only when you explicitly turn on contextual help, are sent to the configured AI provider to generate a response.

## Cookies
A single httpOnly authentication cookie keeps you signed in. No advertising or third-party tracking cookies are set by the software.

## Your choices
You can download a snapshot of your progress from Settings. Contact the operator${BRAND.operator.contactEmail ? ` (${BRAND.operator.contactEmail})` : ""} to delete your account and data.
`;

export default function PrivacyPage() {
  return <Markdown className="text-[15px]">{body}</Markdown>;
}
