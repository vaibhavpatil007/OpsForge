import { Markdown } from "@/components/Markdown";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "Terms of service" };

const body = `
# Terms of service

> **Template – review before production use.** The operator of each deployment must publish terms reviewed for their jurisdiction.

## Acceptable use of lab environments
Lab environments are provided for learning. You may not use them to attack other systems, mine cryptocurrency, send spam, host unrelated services, or attempt to break out of your environment or access other learners' environments. Environments have resource and time limits and may be stopped or destroyed at any time.

## Content
Course content, labs and challenges are provided for educational purposes and may change. Certificates reflect validated work on this platform; they are not vendor certifications.

## Accounts
Keep your credentials confidential. Accounts violating acceptable use may be suspended.

## Trademarks
Docker and Kubernetes are trademarks of their respective owners. ${BRAND.name} is an independent project and is not affiliated with or endorsed by them.
`;

export default function TermsPage() {
  return <Markdown className="text-[15px]">{body}</Markdown>;
}
