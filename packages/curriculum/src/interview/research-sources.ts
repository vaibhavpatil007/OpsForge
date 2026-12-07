/**
 * Sources the weekly research job may read. Only structured, public,
 * syndication-intended endpoints (GitHub Releases API, RSS/Atom feeds) –
 * no scraping of article pages. Only metadata (title, link, date, a short
 * excerpt) is stored; challenges are written as original material.
 */
export interface ResearchSourceSpec {
  key: string;
  name: string;
  kind: "github_releases" | "rss";
  url: string;
  domain: string;
  official: boolean;
}

export const researchSources: ResearchSourceSpec[] = [
  { key: "moby-releases", name: "Docker Engine (moby) releases", kind: "github_releases", url: "https://api.github.com/repos/moby/moby/releases?per_page=10", domain: "docker", official: true },
  { key: "compose-releases", name: "Docker Compose releases", kind: "github_releases", url: "https://api.github.com/repos/docker/compose/releases?per_page=10", domain: "docker", official: true },
  { key: "buildx-releases", name: "Docker Buildx releases", kind: "github_releases", url: "https://api.github.com/repos/docker/buildx/releases?per_page=10", domain: "docker", official: true },
  { key: "docker-blog", name: "Docker blog", kind: "rss", url: "https://www.docker.com/blog/feed/", domain: "docker", official: true },
  { key: "kubernetes-releases", name: "Kubernetes releases", kind: "github_releases", url: "https://api.github.com/repos/kubernetes/kubernetes/releases?per_page=10", domain: "kubernetes", official: true },
  { key: "kubernetes-blog", name: "Kubernetes blog", kind: "rss", url: "https://kubernetes.io/feed.xml", domain: "kubernetes", official: true },
];
