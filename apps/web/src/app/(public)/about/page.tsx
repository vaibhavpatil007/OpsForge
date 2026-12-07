import Link from "next/link";
import { Markdown } from "@/components/Markdown";

export const metadata = { title: "About", description: "Why OpsForge exists and how it teaches DevOps through real environments." };

const body = `
# About OpsForge

OpsForge is a hands-on DevOps engineering academy. It exists because the skills that matter on the job – diagnosing a crash loop at 2 a.m., untangling a network, shipping a secure image – are learned by doing, not by watching.

## How it works

- **Real environments.** Every lab gives you a private Linux environment with its own engine. The terminal is a real shell.
- **Validated outcomes.** Completion is checked against the actual state you built: running containers, network membership, HTTP responses, file contents. Typed commands are never graded.
- **Production-inspired challenges.** Scenarios start from deliberately broken systems so you build troubleshooting instincts.
- **Honest scope.** A technology track opens only when its labs and infrastructure are real. Today that is Docker; Kubernetes is the next track in development.

## Content quality

Lessons, labs and interview challenges are original material written for the platform and checked against official documentation. Weekly challenges that start from public sources keep their source references, and nothing is published without human review.

## Contact

Questions, corrections or partnership enquiries: contact the operator of this OpsForge instance (see your administrator), or open an issue in the project repository.
`;

export default function AboutPage() {
  return (
    <article>
      <Markdown className="text-[15px]">{body}</Markdown>
      <div id="contact" className="mt-10">
        <Link href="/register" className="inline-flex h-10 items-center rounded-md bg-accent px-5 text-sm font-medium text-accent-fg">
          Start learning
        </Link>
      </div>
    </article>
  );
}
