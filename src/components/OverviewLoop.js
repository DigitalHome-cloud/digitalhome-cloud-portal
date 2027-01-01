import * as React from "react";
import { Link, navigate } from "gatsby";
import { useTranslation } from "gatsby-plugin-react-i18next";
import { useAuth } from "../context/AuthContext";
import { useSmartHome } from "../context/SmartHomeContext";

// The "continuous loop" hero: Observe → Design → Build → Run around a central
// habitat node. CTAs link to real destinations (those pages gate auth on their
// own, so a guest clicking through lands on sign-in).

const svg = (children, { w = 21, sw = 1.6 } = {}) => (
  <svg
    width={w}
    height={w}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={sw}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);
const eye = svg(
  <>
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z" />
    <circle cx="12" cy="12" r="3" />
  </>
);
const pen = svg(
  <>
    <path d="M5 19 12 5l7 14z" />
    <path d="M8.5 13h7" />
  </>
);
const cube = svg(
  <>
    <path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" />
    <path d="M12 12v9M4 7.5 12 12l8-4.5" />
  </>,
  { sw: 1.5 }
);
const gauge = svg(
  <>
    <path d="M4 15a8 8 0 0 1 16 0" />
    <path d="M12 15 16 10" />
    <circle cx="12" cy="15" r="1.3" />
  </>
);
const house = svg(
  <>
    <path d="M4 11 12 4l8 7" />
    <path d="M6 10v9h12v-9" />
    <path d="M12 19v-4" />
  </>,
  { w: 34, sw: 1.4 }
);

const Cta = ({ accent, to, external, children }) => {
  const cls = `ov-card-btn ov-btn--${accent}`;
  return external ? (
    <a className={cls} href={to} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <Link className={cls} to={to}>
      {children}
    </Link>
  );
};

// Each step starts with its page, or with a walkthrough of the home on a phone:
// its QR code is shown in the step's own box.
const Stage = ({ pos, accent, icon, title, desc, cta, active, walk }) => (
  <div className={`ov-stage ov-stage--${pos}`}>
    <div className={"ov-card" + (active ? " ov-card--active" : "")}>
      {walk.made?.pos === pos ? (
        <WalkCode made={walk.made} title={title} onClose={walk.close} />
      ) : (
        <>
          <div className={`ov-card-icon ov-ic--${accent}`}>{icon}</div>
          <div className="ov-card-title">{title}</div>
          <div className="ov-card-desc">{desc}</div>
          {cta}
          <button
            type="button"
            className="ov-card-btn ov-card-walk"
            disabled={!!walk.busy}
            onClick={() => walk.start(pos)}
          >
            {walk.busy === pos ? "…" : walk.label}
          </button>
          {walk.error?.pos === pos && (
            <div className="ov-err" role="alert">
              {walk.error.text}
            </div>
          )}
        </>
      )}
    </div>
  </div>
);

const WalkCode = ({ made, title, onClose }) => {
  const { t } = useTranslation();
  return (
    <div className="ov-walk">
      <div className="ov-card-title">{title}</div>
      <div
        className="ov-walk-code"
        role="img"
        aria-label={t("overview.walk", { defaultValue: "Walkthrough" })}
        dangerouslySetInnerHTML={{ __html: made.svg }}
      />
      <div className="ov-card-desc">
        {t("overview.walkScan", {
          until: made.until,
          defaultValue:
            "Scan with your phone. Works until {{until}}, for this home only.",
        })}
      </div>
      <div className="ov-walk-row">
        <a
          className="ov-card-btn ov-card-walk"
          href={made.url}
          target="_blank"
          rel="noreferrer"
        >
          {t("cw.openHere", { defaultValue: "Start on this device" })}
        </a>
        <button
          type="button"
          className="ov-card-btn ov-card-walk"
          onClick={onClose}
        >
          {t("cw.hide", { defaultValue: "Hide" })}
        </button>
      </div>
    </div>
  );
};

/**
 * The walk of the active home, made when its button is pressed: the link is a
 * key to that home, so none is made just by looking at the page. Pressing a
 * step again shows the code it has; another home starts afresh.
 */
const useWalk = (smartHomeId, signedIn) => {
  const { t, i18n } = useTranslation();
  const [codes, setCodes] = React.useState({});
  const [shown, setShown] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState(null);
  const now = React.useRef(smartHomeId);
  now.current = smartHomeId;
  React.useEffect(() => {
    setCodes({});
    setShown("");
    setBusy("");
    setError(null);
  }, [smartHomeId]);

  const start = async (pos) => {
    if (!signedIn || !smartHomeId) {
      navigate(signedIn ? "/fleet/" : "/signin");
      return;
    }
    if (codes[pos]) {
      setShown(pos);
      return;
    }
    setBusy(pos);
    setError(null);
    try {
      const [{ homeIdOf }, { createWalk }, { qrSvg }, { localised }] =
        await Promise.all([
          import("../utils/homeConfig"),
          import("../utils/capture"),
          import("../utils/nfc"),
          import("../capture/model"),
        ]);
      const homeId = await homeIdOf(smartHomeId);
      if (!homeId)
        throw new Error(
          t("overview.walkNoId", {
            defaultValue:
              "Open this home once in Configurations first, so it gets its id.",
          })
        );
      if (now.current !== smartHomeId) return;
      const lang = i18n.language;
      const r = await createWalk(homeId, {
        label: `${t(`cw.stage.${pos}`)} · ${new Date().toLocaleDateString(
          lang
        )}`,
        hours: 24,
        stage: pos,
      });
      const url = localised(r.url, lang);
      const made = {
        pos,
        url,
        svg: await qrSvg(url),
        until: new Date(r.walk.expiresAt).toLocaleString(lang, {
          dateStyle: "short",
          timeStyle: "short",
        }),
      };
      if (now.current !== smartHomeId) return;
      setCodes((c) => ({ ...c, [pos]: made }));
      setShown(pos);
    } catch (e) {
      if (now.current === smartHomeId)
        setError({
          pos,
          text: e?.errors?.[0]?.message ?? e?.message ?? String(e),
        });
    }
    if (now.current === smartHomeId) setBusy("");
  };
  return {
    start,
    busy,
    error,
    made: codes[shown],
    close: () => setShown(""),
    label: `📱 ${t("overview.walk", { defaultValue: "Walkthrough" })}`,
  };
};

const arrow = "M -8 -7 L 3 0 L -8 7";

const OverviewLoop = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const { activeHome, userHomes, setActiveHome } = useSmartHome();
  const homeId = activeHome?.id;
  const homeSet = isAuthenticated && homeId;
  const walk = useWalk(homeId, isAuthenticated);

  return (
    <div className="ov-body">
      <div className="ov-intro">
        <div className="ov-eyebrow">
          {t("overview.eyebrow", { defaultValue: "Welcome" })}
        </div>
        <h1 className="ov-title">
          {t("overview.title", {
            defaultValue: "Your habitat runs on one continuous loop.",
          })}
        </h1>
        <p className="ov-subtitle">
          {t("overview.subtitle", {
            defaultValue:
              "Observe your environment, design with purpose, build effortlessly, and run efficiently. Start where every great habitat begins: by understanding what is already there.",
          })}
        </p>
      </div>

      <div className="ov-loop">
        <svg
          className="ov-loop-svg"
          width="640"
          height="770"
          viewBox="0 0 640 770"
        >
          <ellipse
            className="ov-ring"
            cx="320"
            cy="385"
            rx="220"
            ry="255"
            fill="none"
            stroke="rgba(120,140,130,.28)"
            strokeWidth="1.5"
            strokeDasharray="2 9"
            strokeLinecap="round"
          />
          <g
            stroke="#6fae7e"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            opacity=".85"
          >
            <path d={arrow} transform="translate(476 205) rotate(45)" />
            <path d={arrow} transform="translate(476 565) rotate(135)" />
            <path d={arrow} transform="translate(164 565) rotate(225)" />
            <path d={arrow} transform="translate(164 205) rotate(315)" />
          </g>
        </svg>

        <div className="ov-center">
          <div className="ov-center-icon">{house}</div>
          {homeSet ? (
            <>
              <select
                className="ov-center-select"
                value={homeId}
                aria-label={t("overview.chooseHome", {
                  defaultValue: "Choose your home",
                })}
                onChange={(e) => setActiveHome(e.target.value)}
              >
                {userHomes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id}
                  </option>
                ))}
              </select>
              {activeHome.name !== homeId && (
                <div className="ov-center-name">{activeHome.name}</div>
              )}
            </>
          ) : (
            <>
              <div className="ov-center-title">
                {t("overview.habitat", { defaultValue: "Your habitat" })}
              </div>
              <div className="ov-center-sub">
                {t("overview.notSetUp", { defaultValue: "Not set up yet" })}
              </div>
            </>
          )}
        </div>

        <Stage
          pos="observe"
          walk={walk}
          accent="observe"
          active
          icon={eye}
          title={t("overview.observe.title", { defaultValue: "Observe" })}
          desc={t("overview.observe.desc", {
            defaultValue:
              "The as-is: record what is there, space by space, and keep your digital twin true to the house.",
          })}
          cta={
            <>
              <Cta accent="observe" to="/operator">
                {t("overview.observe.cta", { defaultValue: "Start Observing" })}
              </Cta>
              <Link className="ov-card-btn ov-card-walk" to="/spaces/">
                {t("overview.observe.spaces", { defaultValue: "Spaces" })}
              </Link>
            </>
          }
        />
        <Stage
          pos="design"
          walk={walk}
          accent="design"
          icon={pen}
          title={t("overview.design.title", { defaultValue: "Design" })}
          desc={t("overview.design.desc", {
            defaultValue:
              "The to-be: note what you would like to improve, and compare scenarios and options before anything is built.",
          })}
          cta={
            <>
              <Cta accent="design" to="/spaces/">
                {t("overview.design.cta", { defaultValue: "Model Your Space" })}
              </Cta>
              <Link className="ov-card-btn ov-card-walk" to="/scenarios/">
                {t("sc.title", { defaultValue: "Scenarios" })}
              </Link>
            </>
          }
        />
        <Stage
          pos="build"
          walk={walk}
          accent="build"
          icon={cube}
          title={t("overview.build.title", { defaultValue: "Build" })}
          desc={t("overview.build.desc", {
            defaultValue:
              "Connect your physical elements. Match your sensors and HVAC hardware to your digital twin using a self-pairing edge gateway.",
          })}
          cta={
            <Cta accent="build" to="/link">
              {t("overview.build.cta", { defaultValue: "Pair Hardware" })}
            </Cta>
          }
        />
        <Stage
          pos="run"
          walk={walk}
          accent="run"
          icon={gauge}
          title={t("overview.run.title", { defaultValue: "Run" })}
          desc={t("overview.run.desc", {
            defaultValue:
              "Maintain effortless efficiency. Let quiet background automation gently tune your property to sustain RE2020 compliance and ideal indoor metrics.",
          })}
          cta={
            <Cta accent="run" to="/operator">
              {t("overview.run.cta", { defaultValue: "Launch Automation" })}
            </Cta>
          }
        />
      </div>

      <div className="ov-legend">
        <span>
          <span className="ov-dot" style={{ background: "#62b6c9" }} />
          {t("overview.observe.title", { defaultValue: "Observe" })}
        </span>
        <span className="ov-sep">→</span>
        <span>
          <span className="ov-dot" style={{ background: "#8a8fd6" }} />
          {t("overview.design.title", { defaultValue: "Design" })}
        </span>
        <span className="ov-sep">→</span>
        <span>
          <span className="ov-dot" style={{ background: "#c9954f" }} />
          {t("overview.build.title", { defaultValue: "Build" })}
        </span>
        <span className="ov-sep">→</span>
        <span>
          <span className="ov-dot" style={{ background: "#6fae7e" }} />
          {t("overview.run.title", { defaultValue: "Run" })}
        </span>
        <span className="ov-sep">↺</span>
      </div>
    </div>
  );
};

export default OverviewLoop;
