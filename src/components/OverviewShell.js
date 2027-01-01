import * as React from "react";
import { Link } from "gatsby";
import { useI18next } from "gatsby-plugin-react-i18next";
import { useAuth } from "../context/AuthContext";
import { useSmartHome } from "../context/SmartHomeContext";
import { useTier } from "../utils/useTier";
import { useAppUrl } from "../utils/getAppUrl";
import { HelpLayer, HelpSwitch } from "@dlab5/inventory/react";

// Left-rail shell for the Overview landing. Self-contained (does NOT use the
// shared Layout/Header). Auth-aware: guest vs signed-in changes the Account
// group, the locks, the footer chip, and the top-bar status pill.

const GITHUB_URL = "https://github.com/DigitalHome-cloud";

const S = (children, { w = 16, fill = false, sw = 1.6 } = {}) => (
  <svg
    width={w}
    height={w}
    viewBox="0 0 24 24"
    fill={fill ? "currentColor" : "none"}
    stroke={fill ? "none" : "currentColor"}
    strokeWidth={sw}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);
const IC = {
  compare: S(
    <>
      <rect x="3" y="5" width="7" height="14" rx="1" />
      <rect x="14" y="5" width="7" height="14" rx="1" />
    </>
  ),
  spark: S(
    <>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
      <path d="M12 8.5 13.2 11l2.3 1-2.3 1L12 15.5 10.8 13l-2.3-1 2.3-1z" />
    </>
  ),
  home: S(
    <>
      <path d="M4 11 12 4l8 7" />
      <path d="M6 10v9h12v-9" />
    </>
  ),
  catalog: S(
    <>
      <path d="M12 4 3 9l9 5 9-5z" />
      <path d="M3 14l9 5 9-5" />
    </>
  ),
  leaf: S(<path d="M5 19c0-8 6-12 14-13 0 9-5 14-14 13z" />),
  ontology: S(
    <>
      <circle cx="12" cy="5" r="2" />
      <circle cx="5" cy="18" r="2" />
      <circle cx="19" cy="18" r="2" />
      <path d="M11 7 6 16M13 7l5 9M7 18h10" />
    </>
  ),
  sprout: S(
    <>
      <path d="M12 20v-8" />
      <path d="M12 13c0-4-3-6-7-6 0 4 3 6 7 6z" />
      <path d="M12 11c0-4 3-6 7-6 0 4-3 6-7 6z" />
    </>
  ),
  designer: S(<path d="M5 19 12 5l7 14z" />),
  operator: S(
    <>
      <path d="M4 15a8 8 0 0 1 16 0" />
      <path d="M12 15 16 10" />
    </>
  ),
  fleet: S(<path d="M12 4 5 7v5c0 4 3 7 7 8 4-1 7-4 7-8V7z" />),
  link: S(
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  versions: S(
    <>
      <path d="M12 3 3 8l9 5 9-5z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  vault: S(
    <>
      <rect x="3" y="5" width="18" height="15" rx="2" />
      <circle cx="12" cy="12.5" r="3" />
      <path d="M12 9.5v-1M15 12.5h1" />
    </>
  ),
  scan: S(
    <>
      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
      <path d="M4 12h16" />
    </>
  ),
  label: S(
    <>
      <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>
  ),
  org: S(
    <>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4" />
    </>
  ),
  network: S(
    <>
      <rect x="9" y="3" width="6" height="5" rx="1" />
      <rect x="3" y="16" width="6" height="5" rx="1" />
      <rect x="15" y="16" width="6" height="5" rx="1" />
      <path d="M12 8v4M6 16v-4h12v4" />
    </>,
  ),
  bolt: S(<path d="M13 3 5 14h6l-1 7 8-11h-6z" />),
  drop: S(<path d="M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z" />),
  wrench: S(<path d="M14.5 5.5a4 4 0 0 0 4.9 4.9l-9.1 9.1a2 2 0 0 1-2.8-2.8l9.1-9.1a4 4 0 0 1-2.1-2.1z" />),
  inventory: S(
    <>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M3 12h18" />
      <path d="M7 8V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2" />
      <path d="M10 16h4" />
    </>
  ),
  userPlus: S(
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </>,
    { sw: 1.8 }
  ),
  signIn: S(
    <>
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <path d="M10 17l5-5-5-5" />
      <path d="M15 12H3" />
    </>
  ),
  signOut: S(
    <>
      <path d="M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4" />
      <path d="M14 17l5-5-5-5" />
      <path d="M19 12H7" />
    </>
  ),
  account: S(
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>,
    { sw: 1.7 }
  ),
  plan: S(
    <>
      <path d="M4 12l8-8h5v5l-8 8z" />
      <circle cx="14.5" cy="9.5" r="1.3" />
    </>
  ),
  support: S(
    <path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1.3-4.6A8 8 0 1 1 21 12z" />
  ),
  github: S(
    <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.9-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />,
    { fill: true }
  ),
  lock: S(
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>,
    { w: 12, sw: 2 }
  ),
};

// `help` is the sentence shown on hover (data-help, @dlab5/inventory/react's
// HelpLayer); `soon` marks a place that is planned but not there yet.
const NavLink = ({
  icon,
  label,
  to,
  external,
  active,
  locked,
  soon,
  variant,
  onClick,
  help,
}) => {
  const cls =
    "ov-link" +
    (active ? " ov-link--active" : "") +
    (locked || soon ? " ov-link--locked" : "") +
    (variant ? ` ov-link--${variant}` : "");
  const body = (
    <>
      {icon}
      <span style={{ flex: 1 }}>{label}</span>
      {soon && <span className="ov-soon">soon</span>}
      {locked && !soon && <span className="ov-lock">{IC.lock}</span>}
    </>
  );
  if (locked || soon)
    return (
      <span className={cls} data-help={help} tabIndex={help ? 0 : undefined}>
        {body}
      </span>
    );
  if (onClick)
    return (
      <button type="button" className={cls} onClick={onClick} data-help={help}>
        {body}
      </button>
    );
  if (external)
    return (
      <a className={cls} href={to} target="_blank" rel="noreferrer" data-help={help}>
        {body}
      </a>
    );
  return (
    <Link className={cls} to={to} data-help={help}>
      {body}
    </Link>
  );
};

const OverviewShell = ({
  children,
  active = "overview",
  title = "Overview",
}) => {
  const { isAuthenticated, user, signOut } = useAuth();
  const { activeHome } = useSmartHome();
  const { tier } = useTier();
  const { language, languages, changeLanguage, t } = useI18next();
  const h = (key, fallback) => t(`help.${key}`, { defaultValue: fallback });

  const name =
    user?.idTokenPayload?.name ||
    user?.idTokenPayload?.email ||
    user?.username ||
    "You";
  const homeId = activeHome?.id;
  // PermTek-5: the active home's permaculture habitat (its owners start it there).
  const permtekBase = useAppUrl("permtek5");
  const permtekUrl = homeId
    ? `${permtekBase}/?home=${encodeURIComponent(homeId)}`
    : `${permtekBase}/`;

  const cycleLang = () => {
    const list = languages && languages.length ? languages : ["en"];
    const next = list[(list.indexOf(language) + 1) % list.length];
    changeLanguage(next);
  };

  return (
    <div className="ov">
      <HelpLayer prefix="ov" />
      {/* ── rail ── */}
      <nav className="ov-rail">
        <div className="ov-brand">
          <span className="ov-brand-mark">{IC.home}</span>
          <span className="ov-brand-text">
            digitalhome<b>.cloud</b>
          </span>
        </div>

        <div className="ov-nav">
          <div className="ov-group">Portal</div>
          <NavLink
            icon={IC.home}
            label="Overview"
            to="/"
            active={active === "overview"}
            help={h("rail.overview", "Your homes at a glance: where each one stands, from design to run.")}
          />
          <NavLink
            icon={IC.scan}
            label="Walkthrough"
            to="/walks"
            active={active === "walks"}
            locked={!isAuthenticated}
            help={h("rail.walks", "Walk through your home with a phone and record what is there, room by room: at any time, from planning to operation.")}
          />
          <NavLink
            icon={IC.leaf}
            label="Area data"
            to="/operator"
            active={active === "areadata"}
            help={h("rail.areadata", "Weather, solar, wind and air quality for the areas your homes are in.")}
          />
          <NavLink
            icon={IC.fleet}
            label="Fleet"
            to="/fleet"
            active={active === "fleet"}
            locked={!isAuthenticated}
            help={h("rail.fleet", "Your homes and the edges that run them.")}
          />
          <NavLink
            icon={IC.catalog}
            label="Catalogue"
            to="/inventory/?tab=catalogue"
            active={active === "catalog"}
            locked={!isAuthenticated}
            help={h("rail.catalogue", "The Marketplace: devices from the sellers, to plan with and to take into your catalogue.")}
          />

          <div className="ov-group">Design</div>
          <NavLink
            icon={IC.designer}
            label="Build environment"
            to="/spaces"
            active={active === "spaces"}
            locked={!isAuthenticated}
            help={h("rail.build", "The home's buildings, outdoor areas, levels and rooms: an outline, a plan per level, by the ontology's rules.")}
          />
          <NavLink
            icon={IC.compare}
            label="Scenarios"
            to="/scenarios"
            active={active === "scenarios"}
            locked={!isAuthenticated}
            help={h("rail.scenarios", "To-be designs from a template, side by side: cost, building work, rules and wishes, round by round.")}
          />
          <NavLink
            icon={IC.bolt}
            label="Electrical boards"
            to="/boards"
            active={active === "boards"}
            locked={!isAuthenticated}
            help={h("rail.boards", "The home's distribution boards, sub-boards and meter cabinet: from a template, by the norm of its country, with a bill of materials.")}
          />
          <NavLink
            icon={IC.bolt}
            label="Circuits"
            to="/circuits"
            active={active === "circuits"}
            locked={!isAuthenticated}
            help={h("rail.circuits", "What hangs on each circuit: the devices of the home and generic parts, placed as blocks from board to RCD to circuit.")}
          />
          <NavLink
            icon={IC.plan}
            label="Single-line diagram"
            to="/diagram"
            active={active === "diagram"}
            locked={!isAuthenticated}
            help={h("rail.diagram", "Every board on its own sheet in a D-LAB-5 frame: print it, or download it as SVG or DXF.")}
          />
          <NavLink
            icon={IC.network}
            label="Network"
            to="/network"
            active={active === "network"}
            locked={!isAuthenticated}
            help={h("rail.network", "The home's network: addresses, the reservations for the router, the cabinet its devices sit in, beside what the edge last saw.")}
          />
          <NavLink icon={IC.drop} label="Sanitair" soon help={h("rail.sanitair", "Coming: water supply and drainage, designed like the electrical installation.")} />
          <NavLink
            icon={IC.sprout}
            label="Permaculture"
            to={permtekUrl}
            external={isAuthenticated}
            locked={!isAuthenticated}
            help={h("rail.permaculture", "The garden of your home as a permaculture habitat, in PermTek-5.")}
          />
          <NavLink
            icon={IC.versions}
            label="Configurations"
            to="/configurations"
            active={active === "configurations"}
            locked={!isAuthenticated}
            help={h("rail.configurations", "The live configuration of your home, its earlier versions and your planning options.")}
          />

          <div className="ov-group">Build</div>
          <NavLink
            icon={IC.inventory}
            label="Inventory"
            to="/inventory"
            active={active === "inventory"}
            locked={!isAuthenticated}
            help={h("rail.inventory", "The devices of this home, your organisation's catalogue, its rooms and labels.")}
          />
          <NavLink
            icon={IC.scan}
            label="Scan"
            to="/scan"
            active={active === "scan"}
            locked={!isAuthenticated}
            help={h("rail.scan", "Scan a label with the phone: see what it is, put a device in a room, take it out, link it.")}
          />
          <NavLink
            icon={IC.label}
            label="Labels"
            to="/labels"
            active={active === "labels"}
            locked={!isAuthenticated}
            help={h("rail.labels", "Make and print every label: board strips, QR codes, cable labels, and your own designs with NF C 15-100 symbols.")}
          />

          <div className="ov-group">Run</div>
          <NavLink icon={IC.operator} label="Control Center" soon help={h("rail.control", "Coming: run your home: what is on, what is wrong, what to switch.")} />
          <NavLink icon={IC.wrench} label="Maintenance" soon help={h("rail.maintenance", "Coming: what is due in your home: checks, replacements, warranties.")} />
          <NavLink
            icon={IC.vault}
            label="Vault"
            to="/vault"
            active={active === "vault"}
            locked={!isAuthenticated}
            help={h("rail.vault", "Photos and documents of your home, kept with the configuration they belong to.")}
          />

          <HelpSwitch
            className="ov-helpswitch"
            label={h("switch", "Help")}
            helpOn={h("switch.on", "Turn off these hints when you know your way around.")}
            helpOff={h("switch.off", "Hints are off: turn them on again here.")}
          />

          <div className="ov-group">Settings</div>
          {isAuthenticated ? (
            <>
              <NavLink
                icon={IC.account}
                label="Account"
                to="/userprofile"
                active={active === "account"}
                help={h("rail.account", "Your profile, plan, language and two-step sign-in.")}
              />
              <NavLink icon={IC.signOut} label="Sign out" onClick={signOut} help={h("rail.signout", "Sign out on this browser.")} />
              <NavLink
                icon={IC.org}
                label="Organisation"
                to="/organisation"
                active={active === "organisation"}
                help={h("rail.organisation", "Who owns your homes and keeps their catalogue: its members, homes and linked systems.")}
              />
              <NavLink
                icon={IC.link}
                label="Link an edge"
                to="/link"
                active={active === "link"}
                help={h("rail.link", "Link an edge (a home server or your PC) to your account with the code it shows.")}
              />
              <NavLink
                icon={IC.spark}
                label="Link Claude AI"
                to="/claude"
                active={active === "claude"}
                help={h("rail.claude", "Add digitalhome.cloud to claude.ai as a connector: Claude then works on your homes as you.")}
              />
            </>
          ) : (
            <>
              <NavLink
                icon={IC.userPlus}
                label="Sign up"
                to="/signin?mode=signup"
                variant="primary"
              />
              <NavLink
                icon={IC.signIn}
                label="Sign in"
                to="/signin"
                variant="outline"
              />
            </>
          )}
          <NavLink icon={IC.plan} label="Plans" to="/about" help={h("rail.plans", "What each plan includes.")} />
          <NavLink
            icon={IC.support}
            label="Support"
            to={`${GITHUB_URL}/digitalhome-cloud-portal/issues`}
            external
            help={h("rail.support", "Report a problem or ask for something, on GitHub.")}
          />
          <NavLink icon={IC.github} label="GitHub" to={GITHUB_URL} external help={h("rail.github", "The source code of DigitalHome.Cloud.")} />
        </div>

        <div className="ov-rail-foot">
          <span className="ov-avatar">{IC.account}</span>
          <div>
            <div className="ov-foot-name">
              {isAuthenticated ? name : "Guest"}
            </div>
            <div className="ov-foot-sub">
              {isAuthenticated ? tier || "signed in" : "Not signed in"}
            </div>
          </div>
        </div>
      </nav>

      {/* ── main ── */}
      <div className="ov-main">
        <div className="ov-topbar">
          <div className="ov-topbar-title">
            <b>{title}</b>
            <span className="ov-crumb">
              /{" "}
              {isAuthenticated
                ? homeId || "no home yet"
                : "guest · no home yet"}
            </span>
          </div>
          <div className="ov-topbar-right">
            <button
              type="button"
              className="ov-lang"
              onClick={cycleLang}
              aria-label="Change language"
            >
              {language}
            </button>
            <span
              className={
                "ov-status" + (isAuthenticated ? " ov-status--member" : "")
              }
            >
              <span className="ov-status-dot" />
              {isAuthenticated ? (tier || "member").toUpperCase() : "GUEST"}
            </span>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
};

export default OverviewShell;
