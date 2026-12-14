import { motion } from "framer-motion";
import SilverSilkBg from "../components/SilverSilkBg";
import TextEditor from "../components/TextEditor";

const TAGS = [
  { name: "Gender", cls: "gender" },
  { name: "Racial", cls: "racial" },
  { name: "Appearance", cls: "physical_appearance" },
  { name: "Political", cls: "political" },
  { name: "Toxic", cls: "toxic" },
];

export default function Home() {
  return (
    <>
<SilverSilkBg color="#ff8a5c" speed={1.0} scale={1.0} twist={1.0} />
      <div className="studio-container">
        <motion.section
          className="hero"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
        >
          <h1 className="hero-title">
            See the bias hiding<br />
            in your words<span className="hero-dot">.</span>
          </h1>

          <p className="hero-sub">
            Instant multi-label detection across subtle stereotypes and overt hostility, paired with tone-preserving neutral rewrites.
          </p>

          <div className="hero-tags">
            {TAGS.map((t) => (
              <span key={t.name} className={`hero-tag tag-${t.cls}`}>
                {t.name}
              </span>
            ))}
          </div>
        </motion.section>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: "easeOut" }}
        >
          <TextEditor />
        </motion.div>
      </div>
    </>
  );
}