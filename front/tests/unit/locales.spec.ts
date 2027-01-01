import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

const languages = ["ca", "es", "en"] as const;
type Language = (typeof languages)[number];

function load(language: Language) {
  const file = new URL(`../../src/locales/${language}.json`, import.meta.url);
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Every leaf as [dotted key, text]. */
function leaves(node: object, prefix = ""): [string, string][] {
  return Object.entries(node).flatMap(([key, value]: [string, unknown]) =>
    typeof value === "object" && value !== null
      ? leaves(value, `${prefix}${key}.`)
      : [[prefix + key, String(value)] as [string, string]],
  );
}

/** Key to its sorted placeholder names. */
function shape(language: Language) {
  return Object.fromEntries(
    leaves(load(language)).map(([key, text]) => [key, (text.match(/\{\{\w+\}\}/g) ?? []).sort()]),
  );
}

test("the three languages have the same keys and placeholders", () => {
  expect(shape("es")).toEqual(shape("ca"));
  expect(shape("en")).toEqual(shape("ca"));
});

test("no text is empty", () => {
  for (const language of languages) {
    const empty = leaves(load(language)).filter(([, text]) => text.trim() === "");
    expect(empty, language).toEqual([]);
  }
});

// Comparing the three files with each other cannot see a wrong nesting in all of them.
test("the design's strings sit where t() looks for them", () => {
  for (const language of languages) {
    expect(typeof load(language).ui.why.late, language).toBe("string");
  }
});

// Names, roles and prizes stay word for word (D503, D529).
const locked: Record<Language, object> = {
  "ca": {
    "hero": {
      "badge": "InterHack-2026 · Repte INIBSA",
      "title": "KeepInibsa",
      "description": "Una app standalone que transforma patrons de compra de clíniques dentals en Alerts accionables per a Delegates i Managers.",
      "cta": "See the demo",
      "demo": "Demo Mode",
      "award_inibsa": "1r Premi — Repte INIBSA"
    },
    "footer": {
      "event": "Projecte creat per a InterHack-2026 amb el repte Smart Demand Signals d'INIBSA."
    },
    "team": {
      "eyebrow": "Equip",
      "title": "Contributors i responsabilitats",
      "members": {
        "erik": {
          "role": "Core Full Stack Engineer",
          "description": "Va arquitectar l'aplicació full-stack base amb FastAPI/React, infraestructura DevOps, pipelines de DB i integracions Gemini LLM."
        },
        "ernest": {
          "role": "DevOps & Frontend Engineer",
          "description": "Va liderar el desplegament VPS, funcionalitats frontend bilingües, voice cloning amb ElevenLabs i notificacions per agent."
        },
        "alvaro": {
          "role": "Lead Machine Learning Engineer",
          "description": "Va dissenyar i entrenar les neural networks B2B, ingestion, inference, explicabilitat i routing d'Alerts accionables."
        }
      }
    }
  },
  "es": {
    "hero": {
      "badge": "InterHack-2026 · Reto INIBSA",
      "title": "KeepInibsa",
      "description": "Una app standalone que transforma patrones de compra de clínicas dentales en Alerts accionables para Delegates y Managers.",
      "cta": "See the demo",
      "demo": "Demo Mode",
      "award_inibsa": "1er Premio — Reto INIBSA"
    },
    "footer": {
      "event": "Proyecto creado para InterHack-2026 con el reto Smart Demand Signals de INIBSA."
    },
    "team": {
      "eyebrow": "Equipo",
      "title": "Contributors y responsabilidades",
      "members": {
        "erik": {
          "role": "Core Full Stack Engineer",
          "description": "Arquitectó la aplicación full-stack base con FastAPI/React, infraestructura DevOps, pipelines de DB e integraciones Gemini LLM."
        },
        "ernest": {
          "role": "DevOps & Frontend Engineer",
          "description": "Lideró el despliegue VPS, funcionalidades frontend bilingües, voice cloning con ElevenLabs y notificaciones por agente."
        },
        "alvaro": {
          "role": "Lead Machine Learning Engineer",
          "description": "Diseñó y entrenó las neural networks B2B, ingestion, inference, explicabilidad y routing de Alerts accionables."
        }
      }
    }
  },
  "en": {
    "hero": {
      "badge": "InterHack-2026 · INIBSA Challenge",
      "title": "KeepInibsa",
      "description": "A standalone app that turns dental clinic purchase patterns into actionable Alerts for Delegates and Managers.",
      "cta": "See the demo",
      "demo": "Demo Mode",
      "award_inibsa": "1st Place — INIBSA Challenge"
    },
    "footer": {
      "event": "Project created for InterHack-2026 with INIBSA's Smart Demand Signals challenge."
    },
    "team": {
      "eyebrow": "Team",
      "title": "Contributors and responsibilities",
      "members": {
        "erik": {
          "role": "Core Full Stack Engineer",
          "description": "Architected the foundational full-stack app with FastAPI/React, DevOps infrastructure, DB pipelines and Gemini LLM integrations."
        },
        "ernest": {
          "role": "DevOps & Frontend Engineer",
          "description": "Led VPS deployment, bilingual frontend features, ElevenLabs voice cloning and agent-scoped notifications."
        },
        "alvaro": {
          "role": "Lead Machine Learning Engineer",
          "description": "Designed and trained the B2B neural networks, ingestion, inference, explainability and actionable Alert routing."
        }
      }
    }
  }
};

test("the locked landing texts are unchanged", () => {
  for (const language of languages) {
    const { hero, footer, team } = load(language).landing;
    expect({ hero, footer, team }, language).toEqual(locked[language]);
  }
});

test("every literal key passed to t() in front/src exists in ca, es, and en", () => {
  const srcDir = new URL("../../src", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const keys = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (/\.tsx?$/.test(entry)) {
        const content = readFileSync(full, "utf8");
        for (const match of content.matchAll(/\bt\(\s*(["'])([a-zA-Z0-9_.-]+)\1/g)) {
          keys.add(match[2]);
        }
      }
    }
  };
  walk(srcDir);
  expect(keys.size).toBeGreaterThan(150);

  const trees = Object.fromEntries(languages.map((lang) => [lang, load(lang)])) as Record<
    Language,
    Record<string, unknown>
  >;
  const hasKey = (tree: Record<string, unknown>, dotted: string) => {
    let cur: unknown = tree;
    for (const part of dotted.split(".")) {
      if (typeof cur !== "object" || cur === null) return false;
      cur = (cur as Record<string, unknown>)[part];
    }
    return typeof cur === "string";
  };

  for (const key of keys) {
    for (const lang of languages) {
      expect(existsSync(join(srcDir, "locales", `${lang}.json`))).toBe(true);
      expect(hasKey(trees[lang], key), `missing locale key "${key}" in ${lang}.json`).toBe(true);
    }
  }
});
