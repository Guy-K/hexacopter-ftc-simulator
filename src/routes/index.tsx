import { createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ArrowUpRight, GitBranch, Github, Hexagon } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Hexacopter FTC Simulator — Project" },
    { name: "description", content: "The project page for hexacopter-ftc-simulator. Repository details and Git sync options." },
    { property: "og:title", content: "Hexacopter FTC Simulator" },
    { property: "og:description", content: "Explore the project and its repository connection options." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Index,
});

function Index() {
  return <div className="project-page">
    <header className="project-header">
      <a href="#" className="wordmark"><Hexagon size={26} strokeWidth={1.5} /><span>HEXACOPTER<span className="wordmark-sub">FTC SIMULATOR</span></span></a>
      <a className="header-link" href="#repository">Repository <ArrowUpRight size={15} /></a>
    </header>
    <main>
      <section className="project-intro">
        <div className="intro-copy">
          <div className="eyebrow"><span /> PROJECT / HEXACOPTER-FTC-SIMULATOR</div>
          <h1>Six rotors.<br />One project.<br /><span>A new perspective.</span></h1>
          <p>A dedicated home for <strong>hexacopter-ftc-simulator</strong>. Project documentation and simulator details will be added once the source repository is confirmed.</p>
          <a className="primary-link" href="#repository">Explore the repository setup <ArrowDown size={17} /></a>
          <div className="intro-note">PROJECT PREVIEW <span>Repository not connected</span></div>
        </div>
        <div className="schematic" role="img" aria-label="Conceptual six-rotor hexacopter schematic, not a running simulation">
          <div className="schematic-label">HEX / 06 <span>CONCEPT SCHEMATIC</span></div>
          <svg viewBox="0 0 500 500" fill="none" aria-hidden="true">
            <circle cx="250" cy="250" r="195" className="guide" strokeDasharray="3 8" />
            <circle cx="250" cy="250" r="125" className="guide" />
            <path d="M250 25V475M25 250H475" className="guide" />
            {[0,60,120,180,240,300].map(angle => <g key={angle} transform={`rotate(${angle} 250 250)`}>
              <path d="M239 224L239 91L261 91L261 224" className="arm" />
              <circle cx="250" cy="82" r="53" className="rotor" />
              <ellipse cx="250" cy="82" rx="42" ry="9" className="propeller" transform="rotate(-30 250 82)" />
              <circle cx="250" cy="82" r="8" className="hub" />
            </g>)}
            <path d="M250 207L288 229V271L250 293L212 271V229Z" className="body-shell" />
            <path d="M250 225L272 238V262L250 275L228 262V238Z" className="core" />
            <path d="M244 248L250 238L256 248M250 238V261" className="direction" />
          </svg>
          <div className="schematic-footer"><span>6-ROTOR CONFIGURATION</span><span>ILLUSTRATION ONLY ↗</span></div>
        </div>
      </section>
      <section id="repository" className="repository-section">
        <div><div className="eyebrow">01 / THE REPOSITORY</div><h2>From source to showcase.</h2><p>The next step is confirming the full GitHub repository URL, so this page can reflect the actual project.</p></div>
        <div className="connection-card"><Github size={24}/><div><h3>hexacopter-ftc-simulator</h3><span className="status">Awaiting repository URL</span></div><p>No repository code, releases, or project statistics have been imported.</p></div>
      </section>
      <section className="sync-section"><GitBranch size={24}/><div><h3>Can it sync? Yes, with a new repository.</h3><p>Lovable supports two-way GitHub sync through Project settings → Git. Connecting creates a new repository; it cannot link directly to an existing one. Existing code can be imported first, then synced to a new repository.</p><a href="https://docs.lovable.dev/integrations/github" target="_blank" rel="noreferrer">Read the GitHub sync guide <ArrowUpRight size={15}/></a></div></section>
    </main>
    <footer><span>HEXACOPTER / FTC SIMULATOR</span><span>PROJECT PAGE · PREVIEW</span></footer>
  </div>;
}
