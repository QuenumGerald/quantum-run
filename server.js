require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const vm = require('vm');
const { randomUUID } = require('crypto');
const { spawn } = require('child_process');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

function makeSolutionCheck(solutionCode) {
  return (res) => {
    if (!solutionCode || typeof solutionCode !== 'string') return false;
    try {
      const expectedCtx = vm.createContext({
        console: { log() {}, error() {}, warn() {} },
        Math, String, Number, Array, Object, Boolean, parseInt, parseFloat, Date
      });
      const expected = new vm.Script(`(function() {\n${solutionCode}\n})()`).runInContext(expectedCtx, { timeout: 500 });
      return JSON.stringify(res) === JSON.stringify(expected);
    } catch (e) {
      return false;
    }
  };
}
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";

app.use(cors());
app.use(express.json());

const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
} else {
  app.use(express.static(path.join(__dirname)));
}

// ==========================================================================
// ARCHI RÉELLE (code Mac) — Energer-Scan-Api, TrustID, LBR-*, LBR-Infra
// NestJS + MySQL/TypeORM + S3 eu-west-3
// Terraform LBR-Infra : VPC 10.0.0.0/20, ECS/EC2, ALB, RDS privé, ECR,
// Fargate (crawler, plan-analyzer, connector-api), S3, CloudFront OAC,
// ACM us-east-1, WAF, Route53, envs test / preprod / prod / shared
// ==========================================================================
const PHASES = [
  { id: 1, name: "Energer Scan", symbol: "🜍", subtitle: "NestJS · opérations CEE · TypeORM" },
  { id: 2, name: "TrustID", symbol: "🜔", subtitle: "KYC · JWT · assessment VERIFIED" },
  { id: 3, name: "La Bonne Réponse", symbol: "🜛", subtitle: "Widget · tenants · RAGFlow" },
  { id: 4, name: "AWS compute", symbol: "🜁", subtitle: "ECR · ECS/EC2 · ALB · Fargate" },
  { id: 5, name: "AWS data", symbol: "🜃", subtitle: "VPC · RDS · S3 · CloudFront · WAF" },
  { id: 6, name: "Terraform", symbol: "🝤", subtitle: "modules LBR-Infra · test/preprod/prod" }
];

// Rampe de difficulté (id croissant) :
// 1–4 FACILE (valeur / concat) → 5–10 MOYEN (opérateurs, fonctions vides)
// → 11–16 AVANCÉ (tableaux, objet, if 2 cas) → 17–20 EXPERT (map/filter/reduce/ternaire)
// → 21–22 MAÎTRE (spread + sceau, objet + drapeau calculé).
function difficultyMeta(phase) {
  const table = {
    1: { difficulty: "FACILE", rewardXP: 16 },
    2: { difficulty: "MOYEN", rewardXP: 22 },
    3: { difficulty: "MOYEN", rewardXP: 24 },
    4: { difficulty: "AVANCÉ", rewardXP: 28 },
    5: { difficulty: "EXPERT", rewardXP: 36 },
    6: { difficulty: "MAÎTRE", rewardXP: 45 }
  };
  return table[Number(phase)] || table[3];
}

function fallbackQuestForPhase(phase, questId) {
  const meta = difficultyMeta(phase);
  const templates = {
    1: {
      title: `Le cycle de vie du dossier #${questId}`,
      lesson: "Dans Energer Scan, le lifeCycleStatus d'une opération c'est une variable texte : tu changes le code, le portail change.",
      lore: "Un dossier CEE est encore DRAFT. Passe-le à VERIFIED — le producteur attend le badge du portail.",
      objective: "Passe <code>statut</code> de <code>\"DRAFT\"</code> à <code>\"VERIFIED\"</code>.",
      initialCode: `let statut = "DRAFT";\n\nreturn statut;`,
      solutionCode: `let statut = "VERIFIED";\n\nreturn statut;`,
      hint: "Remplace \"DRAFT\" par \"VERIFIED\"."
    },
    2: {
      title: `Le score TrustID #${questId}`,
      lesson: "<code>*</code> sert à un score KYC : <code>note * 2</code> double un sous-score TrustID.",
      lore: "L'évaluation entreprise est trop timide. Double la note pour le second passage KYC.",
      objective: "Double <code>noteKyc</code> dans <code>resultat</code>.",
      initialCode: `let noteKyc = 25;\n\nlet resultat = 0;\n\nreturn resultat;`,
      solutionCode: `let noteKyc = 25;\nlet resultat = noteKyc * 2;\n\nreturn resultat;`,
      hint: "Fais noteKyc * 2."
    },
    3: {
      title: `Le helper LBR #${questId}`,
      lesson: "Une fonction, c'est un helper du widget LBR : le portail l'appelle, elle rend toujours le même verdict devis.",
      lore: "Le devis BTP a passé le crible. Il faut un helper, pas une phrase recopiée.",
      objective: "Fais rendre <code>\"CONFORME\"</code> à <code>verifierDossier()</code>.",
      initialCode: `function verifierDossier() {\n  \n}\n\nreturn verifierDossier();`,
      solutionCode: `function verifierDossier() {\n  return "CONFORME";\n}\n\nreturn verifierDossier();`,
      hint: "Dans la fonction : return \"CONFORME\";"
    },
    4: {
      title: `Le service Fargate #${questId}`,
      lesson: "Un tableau c'est la liste des repos ECR Terraform : <code>.push()</code> ajoute un service Fargate.",
      lore: "LBR-Infra a déjà lbr-api. Ajoute connector-api — voir fargate_services dans prod/main.tf.",
      objective: "Ajoute <code>\"connector-api\"</code> à <code>reposEcr</code> avec <code>.push()</code>.",
      initialCode: `let reposEcr = ["lbr-api", "energer-api"];\n\nreturn reposEcr;`,
      solutionCode: `let reposEcr = ["lbr-api", "energer-api"];\nreposEcr.push("connector-api");\n\nreturn reposEcr;`,
      hint: "reposEcr.push(\"connector-api\");"
    },
    5: {
      title: `Le filtrage CloudFront #${questId}`,
      lesson: "<code>.filter()</code> cumule deux règles : assez chaud pour CloudFront, pas déjà en RDS.",
      lore: "file-distribution (S3 privé AES256 + OAC, ACM us-east-1). Ne publie que dans la fenêtre de score.",
      objective: "Garde les scores <code>>= 40</code> et <code>< 85</code>.",
      initialCode: `let scores = [10, 55, 90, 42, 20];\n\nlet publies = [];\n\nreturn publies;`,
      solutionCode: `let scores = [10, 55, 90, 42, 20];\nlet publies = scores.filter(r => r >= 40 && r < 85);\n\nreturn publies;`,
      hint: "filter(r => r >= 40 && r < 85)"
    },
    6: {
      title: `L'env Terraform scellé #${questId}`,
      lesson: "Un livrable assemble plusieurs vérités tfvars : tu copies des variables, et tu calcules un drapeau.",
      lore: "environnements/prod n'est prêt que si assez de modules (ecs, lb, rds, s3, waf) sont câblés.",
      objective: "Objet <code>workspace</code> : <code>modulesTf</code>, et <code>pret</code> via <code>modulesTf >= 10</code>.",
      initialCode: `const modulesTf = 12;\n\nconst workspace = {\n  \n};\n\nreturn workspace;`,
      solutionCode: `const modulesTf = 12;\n\nconst workspace = {\n  modulesTf,\n  pret: modulesTf >= 10\n};\n\nreturn workspace;`,
      hint: "workspace = { modulesTf, pret: modulesTf >= 10 }"
    }
  };
  const t = templates[Number(phase)] || templates[3];
  return {
    id: questId,
    phase: Number(phase) || 3,
    title: t.title,
    difficulty: meta.difficulty,
    lesson: t.lesson,
    lore: t.lore,
    objective: t.objective,
    initialCode: t.initialCode,
    solutionCode: t.solutionCode,
    hint: t.hint,
    rewardXP: meta.rewardXP,
    isGenerated: true,
    check: makeSolutionCheck(t.solutionCode)
  };
}

const QUESTS = [
  {
    id: 1,
    phase: 1,
    title: "Le lifeCycleStatus du dossier",
    difficulty: "FACILE",
    lesson: "Dans Energer-Scan-Api (NestJS), le lifeCycleStatus d'une operation TypeORM c'est une string : tu changes le code, le portail React change.",
    lore: "Le dossier CEE est encore <code>\"PENDING\"</code> dans MySQL. Passe-le à <code>\"VERIFIED\"</code> — même geste que TrustID sur une assessment.",
    objective: "Passe <code>statut</code> de <code>\"PENDING\"</code> à <code>\"VERIFIED\"</code>.",
    initialCode: `// operations.entity — Energer Scan\nlet statut = "PENDING";\n\nreturn statut;`,
    solutionCode: `let statut = "VERIFIED";\n\nreturn statut;`,
    hint: "Remplace \"PENDING\" par \"VERIFIED\".",
    rewardXP: 16,
    check: (res, ctx) => res === "VERIFIED" || ctx.statut === "VERIFIED"
  },
  {
    id: 2,
    phase: 1,
    title: "Les modules NestJS",
    difficulty: "FACILE",
    lesson: "Un compteur de modules (users, operations, storage, gemini…) c'est un nombre, sans guillemets.",
    lore: "Energer-Scan-Api compose une dizaine de modules dans app.module.ts. Mets le compteur à 12.",
    objective: "Les <code>nbModules</code> sont à <code>0</code> — mets-les à <code>12</code>.",
    initialCode: `// Nombre de modules Nest chargés\nlet nbModules = 0;\n\nreturn nbModules;`,
    solutionCode: `let nbModules = 12;\n\nreturn nbModules;`,
    hint: "Remplace 0 par 12.",
    rewardXP: 16,
    check: (res, ctx) => res === 12 || ctx.nbModules === 12
  },
  {
    id: 3,
    phase: 1,
    title: "Le flag de conformité CEE",
    difficulty: "FACILE",
    lesson: "<code>true</code> / <code>false</code> c'est le même interrupteur qu'un operation-conformity-status dans Energer Scan.",
    lore: "L'extraction Gemini a vu un écart de ruleset CEE. Allume <code>anomalieDetectee</code>.",
    objective: "Allume <code>anomalieDetectee</code>.",
    initialCode: `// operation-conformity-status\nlet anomalieDetectee = false;\n\nreturn anomalieDetectee;`,
    solutionCode: `let anomalieDetectee = true;\n\nreturn anomalieDetectee;`,
    hint: "Passe false à true.",
    rewardXP: 16,
    check: (res, ctx) => res === true || ctx.anomalieDetectee === true
  },
  {
    id: 4,
    phase: 1,
    title: "La référence d'opération",
    difficulty: "FACILE",
    lesson: "Coller un préfixe et une année avec <code>+</code>, c'est la reference du dossier CEE (colonne snake_case en MySQL).",
    lore: "Forge <code>DOC-2024</code> : c'est ce que le portail affiche dans details-header.",
    objective: "Colle <code>prefixe</code> et <code>annee</code> dans <code>refDocument</code>.",
    initialCode: `let prefixe = "DOC-";\nlet annee = 2024;\n\nlet refDocument = "";\n\nreturn refDocument;`,
    solutionCode: `let prefixe = "DOC-";\nlet annee = 2024;\nlet refDocument = prefixe + annee;\n\nreturn refDocument;`,
    hint: "Utilise prefixe + annee.",
    rewardXP: 18,
    check: (res, ctx) => res === "DOC-2024" || ctx.refDocument === "DOC-2024"
  },
  {
    id: 5,
    phase: 2,
    title: "Le score TrustID",
    difficulty: "MOYEN",
    lesson: "TrustID additionne deux notes KYC avec <code>+</code> : documents entreprise + identité, jamais du texte.",
    lore: "company-assessment : 50 docs, 45 identité. Allie-les pour viser VERIFIED.",
    objective: "Verse <code>noteDocs</code> et <code>noteIdentite</code> dans <code>scoreKyc</code>.",
    initialCode: `let noteDocs = 50;\nlet noteIdentite = 45;\n\nlet scoreKyc = 0;\n\nreturn scoreKyc;`,
    solutionCode: `let noteDocs = 50;\nlet noteIdentite = 45;\nlet scoreKyc = noteDocs + noteIdentite;\n\nreturn scoreKyc;`,
    hint: "Additionne noteDocs + noteIdentite.",
    rewardXP: 20,
    check: (res, ctx) => res === 95 || ctx.scoreKyc === 95
  },
  {
    id: 6,
    phase: 2,
    title: "La durée du JWT",
    difficulty: "MOYEN",
    lesson: "<code>dureeJwt * 2</code> double expiresIn du JWT TrustID, sans réécrire le chiffre.",
    lore: "Le access token expire trop vite en assessment. Double 1000 → 2000.",
    objective: "Double <code>dureeJwt</code> dans <code>nouvelleDuree</code>.",
    initialCode: `let dureeJwt = 1000;\n\nlet nouvelleDuree = 0;\n\nreturn nouvelleDuree;`,
    solutionCode: `let dureeJwt = 1000;\nlet nouvelleDuree = dureeJwt * 2;\n\nreturn nouvelleDuree;`,
    hint: "Utilise dureeJwt * 2.",
    rewardXP: 20,
    check: (res, ctx) => res === 2000 || ctx.nouvelleDuree === 2000
  },
  {
    id: 7,
    phase: 2,
    title: "Le worker TrustID",
    difficulty: "MOYEN",
    lesson: "<code>%</code> répartit les appels KYC : le reste désigne l'instance qui prend l'assessment.",
    lore: "Dix évaluations, trois workers TrustID. Le reste de 10 % 3 vaut 1.",
    objective: "Trouve le nœud avec <code>requetes % noeuds</code>.",
    initialCode: `let requetes = 10;\nlet noeuds = 3;\n\nlet noeud = 0;\n\nreturn noeud;`,
    solutionCode: `let requetes = 10;\nlet noeuds = 3;\nlet noeud = requetes % noeuds;\n\nreturn noeud;`,
    hint: "Le reste de 10 divisé par 3 vaut 1.",
    rewardXP: 22,
    check: (res, ctx) => res === 1 || ctx.noeud === 1
  },
  {
    id: 8,
    phase: 3,
    title: "Le verdict du widget LBR",
    difficulty: "MOYEN",
    lesson: "Une fonction, c'est un helper du widget (lbr-widget.iife.js) : le portail l'appelle, elle rend le même verdict.",
    lore: "Le devis BTP a passé RAGFlow. Renvoie <code>CONFORME</code> depuis le helper.",
    objective: "Fais rendre <code>\"CONFORME\"</code> à <code>verifierConformite()</code>.",
    initialCode: `function verifierConformite() {\n  \n}\n\nreturn verifierConformite();`,
    solutionCode: `function verifierConformite() {\n  return "CONFORME";\n}\n\nreturn verifierConformite();`,
    hint: "Dans la fonction : return \"CONFORME\";",
    rewardXP: 22,
    check: (res) => res === "CONFORME"
  },
  {
    id: 9,
    phase: 3,
    title: "Les tokens RAGFlow",
    difficulty: "MOYEN",
    lesson: "Un helper avec paramètre, c'est LBR-Api : tu verses n'importe quel devis, la règle tokens reste la même.",
    lore: "Un mot de consigne BTP ≈ 2 tokens côté widget. Un seul helper.",
    objective: "<code>estimerTokens(x)</code> rend le double de ce qu'on lui verse.",
    initialCode: `function estimerTokens(x) {\n  \n}\n\nreturn estimerTokens(21);`,
    solutionCode: `function estimerTokens(x) {\n  return x * 2;\n}\n\nreturn estimerTokens(21);`,
    hint: "return x * 2;",
    rewardXP: 24,
    check: (res) => res === 42
  },
  {
    id: 10,
    phase: 3,
    title: "Le libellé du widget",
    difficulty: "MOYEN",
    lesson: "Deux paramètres, c'est deux champs du widget : moteur RAGFlow + référence devis.",
    lore: "Allie le modèle et le devis : <code>Claude-3.5 -> Devis #884</code> — ce que PresentationPage affiche.",
    objective: "<code>formerRapport(modele, devis)</code> assemble les deux avec <code>\" -> \"</code> au milieu.",
    initialCode: `function formerRapport(modele, devis) {\n  \n}\n\nreturn formerRapport("Claude-3.5", "Devis #884");`,
    solutionCode: `function formerRapport(modele, devis) {\n  return modele + " -> " + devis;\n}\n\nreturn formerRapport("Claude-3.5", "Devis #884");`,
    hint: "return modele + \" -> \" + devis;",
    rewardXP: 24,
    check: (res) => res === "Claude-3.5 -> Devis #884"
  },
  {
    id: 11,
    phase: 4,
    title: "Le dépôt ECR Fargate",
    difficulty: "AVANCÉ",
    lesson: "Un tableau c'est la liste des repos ECR Terraform (<code>aws_ecr_repository</code>) : <code>.push()</code> ajoute un service, sans recréer la liste.",
    lore: "LBR-Infra a déjà lbr-api et energer-api. Ajoute <code>connector-api</code> — c'est le service Fargate du main.tf prod.",
    objective: "Ajoute <code>\"connector-api\"</code> à <code>reposEcr</code> avec <code>.push()</code>.",
    initialCode: `let reposEcr = ["lbr-api", "energer-api"];\n\nreturn reposEcr;`,
    solutionCode: `let reposEcr = ["lbr-api", "energer-api"];\nreposEcr.push("connector-api");\n\nreturn reposEcr;`,
    hint: "reposEcr.push(\"connector-api\");",
    rewardXP: 26,
    check: (res) => Array.isArray(res) && res.includes("connector-api") && res.length === 3
  },
  {
    id: 12,
    phase: 4,
    title: "Les objets du bucket S3",
    difficulty: "AVANCÉ",
    lesson: "<code>.length</code> compte les clés S3 du module storage Energer (AWS_S3_COMMON_PRIVATE_BUCKET_NAME, eu-west-3).",
    lore: "Quatre PDF dans le bucket privé. StorageService n'a pas besoin de les compter à la main.",
    objective: "Range <code>file.length</code> dans <code>enAttente</code>.",
    initialCode: `let file = ["Devis_01.pdf", "Facture_88.pdf", "Justificatif_03.pdf", "Attestation.pdf"];\n\nlet enAttente;\n\nreturn enAttente;`,
    solutionCode: `let file = ["Devis_01.pdf", "Facture_88.pdf", "Justificatif_03.pdf", "Attestation.pdf"];\nlet enAttente = file.length;\n\nreturn enAttente;`,
    hint: "enAttente = file.length;",
    rewardXP: 26,
    check: (res) => res === 4
  },
  {
    id: 13,
    phase: 4,
    title: "La tâche ECS prioritaire",
    difficulty: "AVANCÉ",
    lesson: "Les listes commencent à <code>0</code> : le premier service ECS (target group ALB) c'est <code>services[0]</code>.",
    lore: "server_prefixes Terraform : l'API d'abord, pas le front. Elle trône à l'index 0 du launch template.",
    objective: "Sors le premier service dans <code>prioritaire</code>.",
    initialCode: `let services = ["api", "front", "crawler"];\n\nlet prioritaire;\n\nreturn prioritaire;`,
    solutionCode: `let services = ["api", "front", "crawler"];\nlet prioritaire = services[0];\n\nreturn prioritaire;`,
    hint: "prioritaire = services[0];",
    rewardXP: 28,
    check: (res) => res === "api"
  },
  {
    id: 14,
    phase: 4,
    title: "Le dernier event ECS",
    difficulty: "AVANCÉ",
    lesson: "Le dernier élément est à <code>liste.length - 1</code> — comme le dernier event CloudWatch du service ECS.",
    lore: "Le déploiement Fargate : pull image, start task, service stable. Prends le dernier, pas un index en dur.",
    objective: "Range le dernier log dans <code>dernier</code> avec <code>traces[traces.length - 1]</code>.",
    initialCode: `let traces = ["IMAGE_PULLED", "TASK_STARTED", "SERVICE_STABLE"];\n\nlet dernier;\n\nreturn dernier;`,
    solutionCode: `let traces = ["IMAGE_PULLED", "TASK_STARTED", "SERVICE_STABLE"];\nlet dernier = traces[traces.length - 1];\n\nreturn dernier;`,
    hint: "traces[traces.length - 1], pas traces[2].",
    rewardXP: 28,
    check: (res) => res === "SERVICE_STABLE"
  },
  {
    id: 15,
    phase: 4,
    title: "La task definition",
    difficulty: "AVANCÉ",
    lesson: "Un objet <code>{ region, cpu }</code> c'est un bout de task definition ECS / Fargate.",
    lore: "LBR-Infra tourne en <code>eu-west-3</code> (Paris). Grave région et cpu avant le terraform apply.",
    objective: "Crée <code>payload</code> : <code>region: \"eu-west-3\"</code>, <code>cpu: 256</code>.",
    initialCode: `let payload = {};\n\nreturn payload;`,
    solutionCode: `let payload = {\n  region: "eu-west-3",\n  cpu: 256\n};\n\nreturn payload;`,
    hint: "payload.region = \"eu-west-3\"; payload.cpu = 256;",
    rewardXP: 30,
    check: (res) => typeof res === 'object' && res.region === "eu-west-3" && res.cpu === 256
  },
  {
    id: 16,
    phase: 5,
    title: "La règle WAF",
    difficulty: "AVANCÉ",
    lesson: "<code>if</code> doit gérer les deux chemins : sous le seuil le WAF bloque vers revue, au-dessus l'ALB laisse passer.",
    lore: "modules/waf attache l'ALB public. Score 0.55 → HUMAN_REVIEW. 0.90 → AUTO_APPROVED. Les deux cas sont testés.",
    objective: "Écris <code>routerConfiance(s)</code> : si <code>s < 0.70</code> → <code>\"HUMAN_REVIEW\"</code>, sinon <code>\"AUTO_APPROVED\"</code>. On teste les deux scores.",
    initialCode: `function routerConfiance(s) {\n  \n}\n\nreturn [routerConfiance(0.55), routerConfiance(0.90)];`,
    solutionCode: `function routerConfiance(s) {\n  if (s < 0.70) {\n    return "HUMAN_REVIEW";\n  }\n  return "AUTO_APPROVED";\n}\n\nreturn [routerConfiance(0.55), routerConfiance(0.90)];`,
    hint: "if (s < 0.70) return \"HUMAN_REVIEW\"; sinon \"AUTO_APPROVED\".",
    rewardXP: 32,
    check: (res) => Array.isArray(res) && res[0] === "HUMAN_REVIEW" && res[1] === "AUTO_APPROVED"
  },
  {
    id: 17,
    phase: 5,
    title: "Le scaling des AZ",
    difficulty: "EXPERT",
    lesson: "<code>.map()</code> applique une règle à chaque AZ. Ici double + 10 — comme capacity ECS par zone a/b.",
    lore: "VPC LBR : charges par AZ. Un seul <code>.map()</code> : double + 10 de marge ECS.",
    objective: "Pour chaque charge : <code>b * 2 + 10</code>. <code>[10, 20, 30]</code> devient <code>[30, 50, 70]</code>.",
    initialCode: `let chargesAz = [10, 20, 30];\n\nlet capacites = [];\n\nreturn capacites;`,
    solutionCode: `let chargesAz = [10, 20, 30];\nlet capacites = chargesAz.map(b => b * 2 + 10);\n\nreturn capacites;`,
    hint: "chargesAz.map(b => b * 2 + 10)",
    rewardXP: 34,
    check: (res) => Array.isArray(res) && res[0] === 30 && res[1] === 50 && res[2] === 70
  },
  {
    id: 18,
    phase: 5,
    title: "Le filtrage S3 / CloudFront",
    difficulty: "EXPERT",
    lesson: "<code>.filter()</code> cumule deux règles : assez chaud pour CloudFront, pas déjà en RDS.",
    lore: "file-distribution : bucket privé AES256 + OAC. On ne publie via CloudFront que les scores >= 50 et < 90.",
    objective: "Garde les scores <code>>= 50</code> et <code>< 90</code>.",
    initialCode: `let scores = [20, 80, 15, 95, 40, 60];\n\nlet publies = [];\n\nreturn publies;`,
    solutionCode: `let scores = [20, 80, 15, 95, 40, 60];\nlet publies = scores.filter(r => r >= 50 && r < 90);\n\nreturn publies;`,
    hint: "filter(r => r >= 50 && r < 90) — 80 et 60 restent.",
    rewardXP: 36,
    check: (res) => Array.isArray(res) && res.length === 2 && res.includes(80) && res.includes(60) && !res.includes(95)
  },
  {
    id: 19,
    phase: 5,
    title: "La somme CloudWatch",
    difficulty: "EXPERT",
    lesson: "<code>.reduce()</code> écrase les métriques CloudWatch en un chiffre. L'accumulateur part de <code>0</code>.",
    lore: "modules/cloudwatch : quatre points (CPU ECS). Distille-les — c'est l'alarme du mois.",
    objective: "Somme de <code>[10, 20, 30, 15]</code> dans <code>sommeCpu</code> avec <code>.reduce</code>.",
    initialCode: `let metriques = [10, 20, 30, 15];\n\nlet sommeCpu;\n\nreturn sommeCpu;`,
    solutionCode: `let metriques = [10, 20, 30, 15];\nlet sommeCpu = metriques.reduce((a, b) => a + b, 0);\n\nreturn sommeCpu;`,
    hint: "metriques.reduce((a, b) => a + b, 0) — le 0 est le départ.",
    rewardXP: 38,
    check: (res) => res === 75
  },
  {
    id: 20,
    phase: 6,
    title: "Le plan Terraform",
    difficulty: "EXPERT",
    lesson: "<code>condition ? oui : non</code> est un if en une ligne. Comme un apply : env prod seulement si le plan est sain.",
    lore: "environnements/prod vs test. Score 0.9 → APPLICABLE. 0.4 → REJETÉ. Une formule, deux verdicts.",
    objective: "<code>decider(c)</code> : <code>c >= 0.8</code> → <code>\"APPLICABLE\"</code>, sinon <code>\"REJETÉ\"</code>. On teste 0.9 et 0.4.",
    initialCode: `function decider(c) {\n  \n}\n\nreturn [decider(0.9), decider(0.4)];`,
    solutionCode: `function decider(c) {\n  return c >= 0.8 ? "APPLICABLE" : "REJETÉ";\n}\n\nreturn [decider(0.9), decider(0.4)];`,
    hint: "return c >= 0.8 ? \"APPLICABLE\" : \"REJETÉ\";",
    rewardXP: 40,
    check: (res) => Array.isArray(res) && res[0] === "APPLICABLE" && res[1] === "REJETÉ"
  },
  {
    id: 21,
    phase: 6,
    title: "L'alliage des modules Terraform",
    difficulty: "MAÎTRE",
    lesson: "<code>...</code> verse une liste dans une autre. Comme assembler ecs + rds + s3 dans main.tf.",
    lore: "shared puis prod : VPC, RDS privé, puis <code>\"AUDIT_SEALED\"</code>. Une seule cornue Terraform.",
    objective: "Fusionne <code>modulesShared</code> et <code>modulesProd</code> puis ajoute <code>\"AUDIT_SEALED\"</code> dans <code>audit</code>.",
    initialCode: `let modulesShared = ["vpc"];\nlet modulesProd = ["ecs", "rds"];\n\nlet audit = [];\n\nreturn audit;`,
    solutionCode: `let modulesShared = ["vpc"];\nlet modulesProd = ["ecs", "rds"];\nlet audit = [...modulesShared, ...modulesProd, "AUDIT_SEALED"];\n\nreturn audit;`,
    hint: "[...modulesShared, ...modulesProd, \"AUDIT_SEALED\"]",
    rewardXP: 45,
    check: (res) => Array.isArray(res) && res.length === 4 && res[0] === "vpc" && res[3] === "AUDIT_SEALED"
  },
  {
    id: 22,
    phase: 6,
    title: "Le workspace Terraform prod",
    difficulty: "MAÎTRE",
    lesson: "Un livrable assemble plusieurs vérités : tu copies des variables tfvars, et tu calcules un drapeau.",
    lore: "Signe l'env prod LBR-Infra : entreprise Quantum, produit Energer Scan, 22 ressources Terraform, <code>pret</code> si <code>ressources >= 20</code>.",
    objective: "Objet : <code>entreprise</code>, <code>produit</code>, <code>ressources: 22</code>, <code>pret</code> calculé via <code>ressources >= 20</code>.",
    initialCode: `const entreprise = "Quantum of Trust";\nconst produit = "Energer Scan";\nconst ressources = 22;\n\nconst workspace = {\n  \n};\n\nreturn workspace;`,
    solutionCode: `const entreprise = "Quantum of Trust";\nconst produit = "Energer Scan";\nconst ressources = 22;\n\nconst workspace = {\n  entreprise,\n  produit,\n  ressources,\n  pret: ressources >= 20\n};\n\nreturn workspace;`,
    hint: "workspace = { entreprise, produit, ressources, pret: ressources >= 20 }",
    rewardXP: 50,
    check: (res) => typeof res === 'object' && res.entreprise === "Quantum of Trust" && res.produit === "Energer Scan" && res.ressources === 22 && res.pret === true
  }
];

// REGISTRE DES QUÊTES DYNAMIQUES & COMPTES
const generatedQuests = new Map();
const USERS_FILE = process.env.QUANTUM_USERS_FILE || ((process.env.VERCEL || process.env.TMPDIR)
  ? path.join('/tmp', 'data_users.json')
  : path.join(__dirname, 'data_users.json'));

function loadUsersData() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const raw = fs.readFileSync(USERS_FILE, 'utf8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn("Erreur lecture USERS_FILE :", e.message);
  }
  return {};
}

function saveUsersData(users) {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
  } catch (e) {
    console.warn("Erreur écriture USERS_FILE :", e.message);
  }
}

// Connexion / Création instantanée de compte & Multi-Appareils
app.post('/api/auth/login', (req, res) => {
  const { username } = req.body || {};
  if (!username || typeof username !== 'string' || !username.trim()) {
    return res.status(400).json({ error: "Nom d'alchimiste ou Code de Sync requis." });
  }

  const inputStr = username.trim();
  const users = loadUsersData();

  // Recherche directe par nom de compte ou par syncKey
  let foundUser = users[inputStr];

  if (!foundUser) {
    // Chercher par syncKey (insensible à la casse)
    const matchedKey = Object.keys(users).find(u => users[u].syncKey && users[u].syncKey.toLowerCase() === inputStr.toLowerCase());
    if (matchedKey) {
      foundUser = users[matchedKey];
    }
  }

  if (!foundUser) {
    const codePin = Math.floor(1000 + Math.random() * 9000).toString();
    foundUser = {
      username: inputStr,
      syncKey: `${inputStr}#${codePin}`,
      clearedQuests: [],
      gold: 0,
      currentQuestId: 1,
      userCodes: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    users[inputStr] = foundUser;
    saveUsersData(users);
  } else if (!foundUser.syncKey) {
    const codePin = Math.floor(1000 + Math.random() * 9000).toString();
    foundUser.syncKey = `${foundUser.username}#${codePin}`;
    users[foundUser.username] = foundUser;
    saveUsersData(users);
  }

  res.json({
    success: true,
    user: foundUser
  });
});

// Sauvegarde de progression
app.post('/api/user/save-progress', (req, res) => {
  const { username, clearedQuests, gold, currentQuestId, userCodes, codeLabProgress } = req.body || {};
  if (!username || !username.trim()) {
    return res.status(400).json({ error: "Utilisateur inconnu." });
  }

  const inputName = username.trim();
  const users = loadUsersData();
  const matchedKey = users[inputName]
    ? inputName
    : Object.keys(users).find((u) => users[u].syncKey && users[u].syncKey.toLowerCase() === inputName.toLowerCase());
  const cleanName = matchedKey || inputName;

  if (!users[cleanName]) {
    users[cleanName] = {
      username: cleanName,
      clearedQuests: [],
      gold: 0,
      currentQuestId: 1,
      userCodes: {},
      createdAt: new Date().toISOString()
    };
  }

  if (Array.isArray(clearedQuests)) {
    users[cleanName].clearedQuests = clearedQuests;
  }
  if (typeof gold === 'number') {
    users[cleanName].gold = gold;
  }
  if (typeof currentQuestId === 'number' && currentQuestId > 0) {
    users[cleanName].currentQuestId = currentQuestId;
  }
  if (userCodes && typeof userCodes === 'object') {
    users[cleanName].userCodes = { ...(users[cleanName].userCodes || {}), ...userCodes };
  }
  if (codeLabProgress && typeof codeLabProgress === 'object' && Array.isArray(codeLabProgress.exercises) && Array.isArray(codeLabProgress.completed)) {
    users[cleanName].codeLabProgress = codeLabProgress;
  }
  users[cleanName].updatedAt = new Date().toISOString();

  saveUsersData(users);

  res.json({
    success: true,
    user: users[cleanName]
  });
});

// Profil
app.get('/api/user/profile', (req, res) => {
  const username = req.query.username;
  if (!username) {
    return res.status(400).json({ error: "Nom d'utilisateur manquant." });
  }

  const users = loadUsersData();
  const user = users[username.trim()];

  if (!user) {
    return res.status(404).json({ error: "Alchimiste introuvable." });
  }

  res.json({
    success: true,
    user
  });
});

// Health check Render
app.get('/api/health', (req, res) => {
  const usersCount = Object.keys(loadUsersData()).length;
  res.json({
    status: "ok",
    service: "quantum-run-backend",
    geminiModel: GEMINI_MODEL,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GMI_API_KEY),
    usersCount,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// Récupérer les phases et quêtes
app.get('/api/quests', (req, res) => {
  const sanitizedStatic = QUESTS.map(({ check, ...rest }) => rest);
  const sanitizedGenerated = Array.from(generatedQuests.values()).map(({ check, ...rest }) => rest);
  const quests = [...sanitizedStatic, ...sanitizedGenerated].sort((a, b) => a.id - b.id);
  res.json({
    phases: PHASES,
    quests
  });
});

// Moteur de Saga Continue Gemini 3.6 Flash
const geminiCache = new Map();
let lastGeminiCallTime = 0;
const MIN_GEMINI_INTERVAL_MS = 2000;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function callGeminiForSaga({ previousQuest, phase, geminiKey }) {
  const apiKey = geminiKey || process.env.GEMINI_API_KEY || process.env.GMI_API_KEY || process.env.GOOGLE_API_KEY;

  if (!apiKey) return null;

  const cacheKey = `p${phase}_prev${previousQuest?.id || 0}`;
  if (geminiCache.has(cacheKey)) {
    return geminiCache.get(cacheKey);
  }

  const now = Date.now();
  const timeSinceLastCall = now - lastGeminiCallTime;
  if (timeSinceLastCall < MIN_GEMINI_INTERVAL_MS) {
    await sleep(MIN_GEMINI_INTERVAL_MS - timeSinceLastCall);
  }

  const prevTitle = previousQuest?.title || "aucune";
  const difficultyByPhase = {
    1: "FACILE — une seule valeur à changer, presque tout est déjà là. Interdit : fonctions, tableaux, if, map.",
    2: "MOYEN — écrire un opérateur (+, *, %) soi-même, résultat vide. Interdit : fonctions, tableaux, if.",
    3: "MOYEN+ — fonction à trous, corps VIDE, return à écrire. Interdit : changer une string hors fonction, map/filter.",
    4: "AVANCÉ — tableau/objet, .push / .length / index / length-1. Interdit : juste changer une valeur, if/map.",
    5: "EXPERT — if/map/filter/reduce, OBLIGATOIREMENT DEUX conditions ou DEUX cas testés. Interdit : exercice à une seule opération.",
    6: "MAÎTRE — combiner 2 techniques (spread + sceau, objet + drapeau calculé). Pas de spoil dans initialCode."
  };
  const phaseDiff = difficultyByPhase[phase] || difficultyByPhase[3];
  const exampleByPhase = {
    1: {
      title: "Le sceau de la facture",
      lesson: "Dans Energer, le statut d'un document c'est une variable texte : tu changes le contenu, le dashboard change.",
      lore: "Le vil DRAFT repose dans le creuset. Transmute-le en VERIFIED.",
      objective: "Passe statut de DRAFT à VERIFIED.",
      initialCode: "let statut = \\\"DRAFT\\\";\\n\\nreturn statut;",
      solutionCode: "let statut = \\\"VERIFIED\\\";\\n\\nreturn statut;",
      hint: "Remplace DRAFT par VERIFIED."
    },
    2: {
      title: "Le double du score KYC",
      lesson: "* double une note TrustID : noteKyc * 2.",
      lore: "Le second passage KYC est trop timide. Double la note.",
      objective: "Double noteKyc dans resultat.",
      initialCode: "let noteKyc = 25;\\n\\nlet resultat = 0;\\n\\nreturn resultat;",
      solutionCode: "let noteKyc = 25;\\nlet resultat = noteKyc * 2;\\nreturn resultat;",
      hint: "Utilise noteKyc * 2."
    },
    3: {
      title: "Le sceau de conformité",
      lesson: "Une fonction, c'est un helper du SaaS : on l'appelle, elle rend toujours le même verdict.",
      lore: "Le devis a passé le crible. Un sort, pas une phrase recopiée.",
      objective: "Fais rendre CONFORME à verifierDossier().",
      initialCode: "function verifierDossier() {\\n  \\n}\\n\\nreturn verifierDossier();",
      solutionCode: "function verifierDossier() {\\n  return \\\"CONFORME\\\";\\n}\\n\\nreturn verifierDossier();",
      hint: "return \\\"CONFORME\\\";"
    },
    4: {
      title: "Le dernier event ECS",
      lesson: "Le dernier élément est à liste.length - 1 — ça marche même si la file change.",
      lore: "L'audit veut le dernier sceau de la trace. Ne compte pas à la main.",
      objective: "Range le dernier log dans dernier avec traces[traces.length - 1].",
      initialCode: "let traces = [\\\"A\\\", \\\"B\\\", \\\"C\\\"];\\n\\nlet dernier;\\n\\nreturn dernier;",
      solutionCode: "let traces = [\\\"A\\\", \\\"B\\\", \\\"C\\\"];\\nlet dernier = traces[traces.length - 1];\\nreturn dernier;",
      hint: "traces[traces.length - 1], pas traces[2]."
    },
    5: {
      title: "Le filtrage des impuretés",
      lesson: ".filter() peut cumuler deux règles : assez risqué, mais pas déjà tranché.",
      lore: "CloudFront ne publie que dans une fenêtre de score.",
      objective: "Garde les scores >= 50 et < 90.",
      initialCode: "let scores = [20, 80, 15, 95];\\n\\nlet publies = [];\\n\\nreturn publies;",
      solutionCode: "let scores = [20, 80, 15, 95];\\nlet publies = scores.filter(r => r >= 50 && r < 90);\\nreturn publies;",
      hint: "filter(r => r >= 50 && r < 90)"
    },
    6: {
      title: "Le workspace scellé",
      lesson: "Un livrable assemble plusieurs vérités : tu copies des variables, et tu calcules un drapeau.",
      lore: "Signe l'env Terraform : pret seulement si assez de modules.",
      objective: "Objet workspace : modulesTf, et pret via modulesTf >= 10.",
      initialCode: "const modulesTf = 12;\\n\\nconst workspace = {\\n  \\n};\\n\\nreturn workspace;",
      solutionCode: "const modulesTf = 12;\\nconst workspace = { modulesTf, pret: modulesTf >= 10 };\\nreturn workspace;",
      hint: "{ modulesTf, pret: modulesTf >= 10 }"
    }
  };
  const example = exampleByPhase[phase] || exampleByPhase[3];

  const phaseName = (PHASES.find(p => p.id === Number(phase)) || {}).name || `phase ${phase}`;
  const prompt = `Tu génères une micro-quête JavaScript dans les vrais produits Quantum of Trust, avec UNE TOUCHE d'alchimie (creuset, athanor, sceau) — jamais à la place du cas métier.
THÈME OBLIGATOIRE : rester dans « ${phaseName} » (phase ${phase}), le MÊME thème que la quête précédente « ${prevTitle} ». Interdit de changer de produit (pas de TrustID si on est en Terraform, pas d'Energer Scan si on est en AWS compute).
DIFFICULTÉ OBLIGATOIRE (phase ${phase}) : ${phaseDiff}
La difficulté DOIT augmenter avec la phase. Interdit de générer un "change la string" si phase >= 3. Interdit un simple * 2 si phase >= 4.
Produits RÉELS uniquement, d'après le code Mac :
- Energer-Scan-Api : NestJS, TypeORM/MySQL, modules operations/storage/gemini, S3 eu-west-3
- Energer-TrustID-Api : KYC, JWT, VERIFIED
- LBR-Api / LBR-Portal / LBR-Widget / LBR-BO : widget, tenants, RAGFlow
- LBR-Infra Terraform : VPC 10.0.0.0/20, ECS+EC2+ASG, ALB, RDS privately_accessible=false, ECR, Fargate (crawler, plan-analyzer, connector-api), S3, CloudFront OAC, ACM us-east-1, WAF, Route53, envs shared/test/preprod/prod, région eu-west-3
INTERDIT : QTIS UX, Trust Studio, Pipelines IA génériques, e-commerce, panier, tickets Jira, syntaxe gratuite, alchimie sans produit. Inventer un service AWS qui n'est pas dans LBR-Infra est interdit.
INTERDIT : recopier la quête précédente (« ${prevTitle} »).
RÈGLE : initialCode est un TROU. Ne mets JAMAIS la solution dedans. Moins de commentaires spoilers si phase >= 4.
RÈGLE : "lesson" = UNE phrase concrète : concept JS + usage dans le SaaS (pas de métaphore à la place de l'explication).
RÈGLE : "lore" = 1-2 phrases produit + une image alchimique légère.
RÈGLE : variables parlantes alignées sur le thème (statut, noteKyc, dureeJwt, reposEcr, services, payload, modulesTf, scores). Le nom dans objective DOIT être le même que dans initialCode.
"objective" en tutoiement, sans "Déclarez / Complétez / Calculez".

Réponds STRICTEMENT en JSON :
{
  "title": "${example.title}",
  "storyContinuity": "",
  "lesson": "${example.lesson}",
  "lore": "${example.lore}",
  "objective": "${example.objective}",
  "initialCode": "${example.initialCode}",
  "solutionCode": "${example.solutionCode}",
  "hint": "${example.hint}"
}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  try {
    lastGeminiCallTime = Date.now();
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });

    if (response.ok) {
      const data = await response.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        const parsed = JSON.parse(rawText);
        geminiCache.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch (err) {
    console.warn("Erreur Gemini API :", err.message);
  }

  return null;
}

// Endpoint de Génération de la Quête Suivante
app.post('/api/quests/generate-saga', async (req, res) => {
  const { previousQuestId, phase, userGeminiKey } = req.body || {};
  const prevQuest = QUESTS.find(q => q.id === Number(previousQuestId)) || generatedQuests.get(Number(previousQuestId));
  const questId = QUESTS.length + generatedQuests.size + 1;
  let nextPhase = Number(phase) || prevQuest?.phase || 1;
  if (!Number.isFinite(nextPhase) || nextPhase < 1) nextPhase = 1;
  if (nextPhase > 6) nextPhase = 6;

  const geminiData = await callGeminiForSaga({
    previousQuest: prevQuest,
    phase: nextPhase,
    geminiKey: userGeminiKey
  });

  if (geminiData && geminiData.initialCode && geminiData.objective) {
    const meta = difficultyMeta(nextPhase);
    const newQuest = {
      id: questId,
      phase: nextPhase,
      title: geminiData.title || `Cas workspace #${questId}`,
      difficulty: meta.difficulty,
      lesson: geminiData.lesson || "Dans un SaaS IA, tu changes une valeur métier, puis tu la rends avec return — même geste qu'un helper du workspace.",
      lore: geminiData.lore || "Un nouveau cas arrive sur Energer Scan, TrustID ou La Bonne Réponse.",
      objective: geminiData.objective,
      initialCode: geminiData.initialCode,
      solutionCode: geminiData.solutionCode,
      hint: geminiData.hint,
      rewardXP: meta.rewardXP,
      isGenerated: true,
      check: makeSolutionCheck(geminiData.solutionCode)
    };

    generatedQuests.set(newQuest.id, newQuest);
    const { check, ...sanitized } = newQuest;
    return res.json({
      success: true,
      quest: sanitized,
      source: `Google Gemini (${GEMINI_MODEL})`
    });
  }

  // Fallback procédural : même rampe que le parcours (phase 1 FACILE → 6 MAÎTRE)
  const proceduralQuest = fallbackQuestForPhase(nextPhase, questId);

  generatedQuests.set(proceduralQuest.id, proceduralQuest);
  const { check, ...sanitized } = proceduralQuest;
  res.json({
    success: true,
    quest: sanitized,
    source: "Quantum (Energer · TrustID · LBR)"
  });
});

// Endpoint Copilote ORBIT IA (Gemini 3.6 Flash)
async function callGeminiForOrbitChat({ message, quest, geminiKey }) {
  const apiKey = geminiKey || process.env.GEMINI_API_KEY || process.env.GMI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) return null;

  const prompt = `Tu es ORBIT, copilote de l'archi Quantum réelle : Energer Scan (NestJS), TrustID, LBR, Terraform LBR-Infra (VPC, ECS, ALB, RDS, S3, CloudFront, Fargate, WAF, eu-west-3).
Tu parles comme un mentor code/infra. Touche d'alchimie légère, jamais à la place du vrai nom de module AWS/Terraform. INTERDIT : inventer Trust Studio, QTIS UX, ou un service AWS absent du repo LBR-Infra.
1 phrase de principe (concept JS + usage SaaS), puis l'action. Pas de "exercice / consigne / déclarez".
Quête actuelle #${quest?.id || 1} : "${quest?.title || 'Quête'}".
Micro-cours : "${quest?.lesson || ''}".
À faire : "${quest?.objective || 'Coder'}".
Indice : "${quest?.hint || 'Vérifie le code'}".

Question : "${message}"

Réponds en 2 phrases max, concret, utile. Si on demande de l'aide, commence par le principe.`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });

    if (response.ok) {
      const data = await response.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) return rawText.trim();
    }
  } catch (err) {}
  return null;
}

app.post('/api/orbit/chat', async (req, res) => {
  const { message, questId, userGeminiKey } = req.body || {};
  const quest = QUESTS.find(q => q.id === Number(questId)) || generatedQuests.get(Number(questId)) || QUESTS[0];

  const aiReply = await callGeminiForOrbitChat({ message, quest, geminiKey: userGeminiKey });

  if (aiReply) {
    return res.json({
      reply: aiReply,
      source: `Google Gemini (${GEMINI_MODEL})`,
      timestamp: new Date().toISOString()
    });
  }

  const lower = (message || '').toLowerCase();
  let reply = `Conseil pour ${quest.title} : ${quest.hint}`;
  if (lower.includes('indice') || lower.includes('aide')) {
    reply = `💡 Conseil : ${quest.hint}`;
  }

  res.json({
    reply,
    source: "Athanor Core",
    timestamp: new Date().toISOString()
  });
});

// Transmutation & Validation Sandbox VM
app.post('/api/transmute', (req, res) => {
  const { questId, code } = req.body;
  const quest = QUESTS.find(q => q.id === Number(questId)) || generatedQuests.get(Number(questId));

  if (!quest) {
    return res.status(404).json({ success: false, error: "Quête introuvable." });
  }

  if (!code || typeof code !== 'string') {
    return res.status(400).json({ success: false, error: "Le creuset est vide !" });
  }

  const capturedLogs = [];
  const customConsole = {
    log: (...args) => capturedLogs.push(args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')),
    error: (...args) => capturedLogs.push('ERROR: ' + args.join(' ')),
    warn: (...args) => capturedLogs.push('WARN: ' + args.join(' '))
  };

  const sandboxContext = {
    console: customConsole,
    Math,
    String,
    Number,
    Array,
    Object,
    Boolean,
    parseInt,
    parseFloat,
    Date
  };

  const context = vm.createContext(sandboxContext);

  try {
    const wrappedCode = `(function() {\n${code}\n})()`;
    const script = new vm.Script(wrappedCode);

    const startTime = performance.now();
    const result = script.runInContext(context, { timeout: 1000 });
    const durationMs = performance.now() - startTime;

    const isSuccess = quest.check ? quest.check(result, sandboxContext) : true;

    if (isSuccess) {
      res.json({
        success: true,
        result,
        logs: capturedLogs,
        executionTimeMs: Math.round(durationMs * 100) / 100,
        rewardXP: quest.rewardXP || 16,
        message: `✨ Transmutation validée ! (+${quest.rewardXP || 16} XP)`
      });
    } else {
      res.json({
        success: false,
        result,
        logs: capturedLogs,
        executionTimeMs: Math.round(durationMs * 100) / 100,
        error: `La transmutation n'a pas atteint la pureté attendue. Indice : ${quest.hint}`
      });
    }
  } catch (err) {
    res.json({
      success: false,
      error: err.message,
      logs: capturedLogs,
      executionTimeMs: 0,
      message: `❌ Erreur du fourneau serveur : ${err.message}`
    });
  }
});

// Exercices ancrés dans les fonctions de include/linux/list.h (Linux v6.12).
const linuxExercises = [
  { id: 'init', title: 'Initialiser une liste', lesson: 'Une liste vide pointe vers sa propre tête dans les deux sens.', objective: 'Complète l’initialisation du pointeur prev avec WRITE_ONCE.', hint: 'Inspire-toi de la ligne qui initialise next.', initialCode: 'static inline void INIT_LIST_HEAD(struct list_head *list)\n{\n    WRITE_ONCE(list->next, list);\n    // Initialise prev ici.\n}', sourceCode: 'static inline void INIT_LIST_HEAD(struct list_head *list)\n{\n    WRITE_ONCE(list->next, list);\n    WRITE_ONCE(list->prev, list);\n}', sourceUrl: 'https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L27-L38' },
  { id: 'delete', title: 'Relier les voisins', lesson: 'Supprimer un élément implique de relier ses voisins entre eux.', objective: 'Complète la mise à jour du pointeur prev du nœud next.', hint: 'Le précédent de next doit devenir prev.', initialCode: 'static inline void __list_del(struct list_head *prev, struct list_head *next)\n{\n    // Mets à jour le pointeur prev de next.\n    WRITE_ONCE(prev->next, next);\n}', sourceCode: 'static inline void __list_del(struct list_head * prev, struct list_head * next)\n{\n    next->prev = prev;\n    WRITE_ONCE(prev->next, next);\n}', sourceUrl: 'https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L186-L199' },
  { id: 'move', title: 'Déplacer un élément', lesson: 'Déplacer une entrée nécessite de la retirer de sa liste puis de l’ajouter à une autre.', objective: 'Complète la fonction en ajoutant list en tête de la liste head.', hint: 'Utilise list_add avec l’entrée puis la tête.', initialCode: 'static inline void list_move(struct list_head *list, struct list_head *head)\n{\n    __list_del_entry(list);\n    // Ajoute list à head.\n}', sourceCode: 'static inline void list_move(struct list_head *list, struct list_head *head)\n{\n    __list_del_entry(list);\n    list_add(list, head);\n}', sourceUrl: 'https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L291-L300' },
];

async function codeLabCompletion(messages) {
  const response = await fetch('https://api.gmi-serving.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GMI_API_KEY}` },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ model: process.env.GMI_MODEL || 'deepseek-ai/DeepSeek-V4-Pro', messages, max_tokens: 700 }),
  });
  if (!response.ok) throw new Error(`Le service GMI a répondu avec le statut ${response.status}. Vérifie la clé et le modèle.`);
  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  if (!content) throw new Error('Le service GMI n’a pas renvoyé de réponse.');
  return content;
}

app.get('/api/code-lab/exercises', (req, res) => {
  res.json({ exercises: linuxExercises.map(({ sourceCode, ...exercise }) => exercise) });
});

app.post('/api/code-lab/generate', async (req, res) => {
  const previous = linuxExercises.findIndex(exercise => exercise.id === req.body?.previousId || exercise.id === req.body?.previousBaseId);
  const next = linuxExercises[(previous + 1) % linuxExercises.length];
  const { sourceCode, ...exercise } = next;
  if (!process.env.GMI_API_KEY) return res.json({ exercise, source: 'Parcours intégré' });
  try {
    const content = await codeLabCompletion([
      { role: 'system', content: 'Tu rédiges un exercice concis en français pour apprendre le code C. Réponds uniquement en JSON avec les champs title, lesson, objective et hint. Ajoute un champ initialCode contenant un exercice C à trous fondé sur la fonction source fournie, sans inclure sa solution complète. Crée un défi de compréhension cohérent avec cette fonction. Ne révèle pas la solution dans l’indice. Ne prétends pas que les portions modifiées sont du code original.' },
      { role: 'user', content: JSON.stringify({ lesson: next.lesson, objective: next.objective, hint: next.hint, code_original: next.sourceCode, exercice_precedent: req.body?.previousTitle || '' }) },
    ]);
    const parsed = JSON.parse(content.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, ''));
    for (const key of ['title', 'lesson', 'objective', 'hint', 'initialCode']) {
      if (typeof parsed[key] !== 'string' || !parsed[key].trim() || parsed[key].length > (key === 'initialCode' ? 5000 : 500)) throw new Error('Réponse invalide');
    }
    res.json({ exercise: { ...exercise, id: randomUUID(), baseId: next.id, title: parsed.title, lesson: parsed.lesson, objective: parsed.objective, hint: parsed.hint, initialCode: parsed.initialCode }, source: 'GMI Cloud' });
  } catch (error) {
    res.json({ exercise, source: 'Parcours intégré' });
  }
});

app.post('/api/code-lab/review', async (req, res) => {
  const { code, exerciseId, baseId, objective } = req.body || {};
  const exercise = linuxExercises.find(item => item.id === (baseId || exerciseId));
  if (!exercise || typeof code !== 'string' || !code.trim() || code.length > 12000) {
    return res.status(400).json({ error: 'Exercice inconnu ou code invalide.' });
  }
  if (!process.env.GMI_API_KEY) return res.status(503).json({ error: 'Configure GMI_API_KEY sur le serveur pour utiliser le mentor.' });
  try {
    const content = await codeLabCompletion([
      { role: 'system', content: 'Tu es un mentor C. Compare la réponse de l’élève au code source et à la consigne. Accepte les variantes C équivalentes. Réponds exclusivement en JSON : {"correct": true ou false, "feedback": "retour court en français"}. Ne donne pas la solution en cas d’erreur. Tu analyses le texte sans l’exécuter ni le compiler.' },
      { role: 'user', content: JSON.stringify({ objective: typeof objective === 'string' && objective.length <= 500 ? objective : exercise.objective, source: exercise.sourceCode, answer: code }) },
    ]);
    const result = JSON.parse(content.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, ''));
    if (typeof result.correct !== 'boolean' || typeof result.feedback !== 'string' || !result.feedback.trim()) throw new Error('Réponse invalide');
    res.json({ correct: result.correct, feedback: result.feedback });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Impossible de contacter GMI Cloud.' });
  }
});

app.post('/api/code-lab/chat', async (req, res) => {
  const { message, code, baseId, exerciseId, objective } = req.body || {};
  const exercise = linuxExercises.find(item => item.id === (baseId || exerciseId));
  if (!exercise || typeof message !== 'string' || !message.trim() || message.length > 2000 || typeof code !== 'string' || code.length > 12000) {
    return res.status(400).json({ error: 'Question ou exercice invalide.' });
  }
  if (!process.env.GMI_API_KEY) return res.status(503).json({ error: 'Configure GMI_API_KEY sur le serveur pour utiliser le mentor.' });
  try {
    const reply = await codeLabCompletion([
      { role: 'system', content: 'Tu es un mentor de programmation C. Réponds en français, de manière concise et pédagogique. Aide l’élève à résoudre son exercice sans donner directement la solution sauf s’il la demande. Le code est analysé sans être exécuté.' },
      { role: 'user', content: JSON.stringify({ objective: typeof objective === 'string' ? objective.slice(0, 500) : exercise.objective, source: exercise.sourceCode, code, question: message }) },
    ]);
    res.json({ reply });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Impossible de contacter GMI Cloud.' });
  }
});

app.post('/api/code-lab/run', (req, res) => {
  const { code, exerciseId, baseId } = req.body || {};
  const exercise = linuxExercises.find(item => item.id === (baseId || exerciseId));
  if (!exercise || typeof code !== 'string' || !code.trim() || code.length > 12000) {
    return res.status(400).json({ error: 'Exercice inconnu ou code invalide.' });
  }
  const header = `#include <assert.h>\n#include <stdio.h>\nstruct list_head { struct list_head *next, *prev; };\n#define WRITE_ONCE(x, v) ((x) = (v))\nstatic inline void __list_del_entry(struct list_head *entry) { entry->prev->next = entry->next; entry->next->prev = entry->prev; }\nstatic inline void list_add(struct list_head *entry, struct list_head *head) { entry->next = head->next; entry->prev = head; head->next->prev = entry; head->next = entry; }\n`;
  const checks = {
    init: `int main(void) { struct list_head head = {0}; INIT_LIST_HEAD(&head); assert(head.next == &head && head.prev == &head); puts("Test réussi : la liste vide pointe vers elle-même."); return 0; }`,
    delete: `int main(void) { struct list_head prev, next; prev.next = 0; next.prev = 0; __list_del(&prev, &next); assert(prev.next == &next && next.prev == &prev); puts("Test réussi : les deux voisins sont reliés."); return 0; }`,
    move: `int main(void) { struct list_head a, b, item; a.next = &item; a.prev = &item; item.next = &a; item.prev = &a; b.next = &b; b.prev = &b; list_move(&item, &b); assert(a.next == &a && a.prev == &a && b.next == &item && b.prev == &item && item.next == &b && item.prev == &b); puts("Test réussi : l’entrée a changé de liste."); return 0; }`,
  };
  // Les variantes générées ont leur propre consigne : on compile sans leur appliquer
  // à tort les tests de l'exercice intégré.
  const generated = Boolean(baseId);
  const program = `${header}\n${code}\n${generated ? 'int main(void) { return 0; }' : checks[exercise.id]}\n`;
  const containerName = `quantum-code-${randomUUID()}`;
  const runner = spawn('docker', ['run', '--rm', '-i', '--name', containerName, '--pull=never', '--network=none', '--read-only', '--tmpfs', '/tmp:rw,exec,nosuid,nodev,size=32m', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=64', '--memory=256m', '--cpus=1', '--user=65534:65534', 'gcc:14', 'sh', '-c', 'cat > /tmp/exercise.c && gcc -std=c11 -Wall -Wextra -o /tmp/exercise /tmp/exercise.c && /tmp/exercise'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '';
  let finished = false;
  const collect = chunk => { output = (output + chunk.toString()).slice(0, 12000); };
  runner.stdout.on('data', collect);
  runner.stderr.on('data', collect);
  runner.stdin.on('error', () => {});
  runner.stdin.end(program);
  const timeout = setTimeout(() => {
    if (finished) return;
    const cleanup = spawn('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
    cleanup.on('error', () => {});
    runner.kill('SIGKILL');
    if (!res.headersSent) res.status(408).json({ error: 'Temps d’exécution dépassé.' });
  }, 20000);
  runner.on('error', () => {
    finished = true; clearTimeout(timeout);
    if (!res.headersSent) res.status(503).json({ error: 'Docker est nécessaire pour exécuter le code.' });
  });
  runner.on('close', exitCode => {
    finished = true; clearTimeout(timeout);
    if (res.headersSent) return;
    if (output.includes('No such image') || output.includes('Unable to find image')) return res.status(503).json({ error: 'Installe l’image Docker gcc:14 pour exécuter le code.' });
    return res.json({ success: exitCode === 0, compiledOnly: generated, output: output.trim() || (exitCode === 0 ? 'Compilation réussie.' : 'La compilation ou l’exécution a échoué.') });
  });
});

// SPA Fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  const indexHtml = path.join(distPath, 'index.html');
  if (fs.existsSync(indexHtml)) {
    return res.sendFile(indexHtml);
  }
  next();
});

// Lancement du serveur (Si exécuté directement, ex: Node/Render)
if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n==================================================`);
    console.log(`⚗️  QUANTUM RUN — SERVEUR BACKEND ACTIF`);
    console.log(`🚀 Port d'écoute : http://localhost:${PORT}`);
    console.log(`🧠 Modèle IA : Google Gemini (${GEMINI_MODEL})`);
    console.log(`🔑 Clé API Gemini configurée : ${Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GMI_API_KEY) ? 'OUI' : 'NON'}`);
    console.log(`📡 Prêt pour déploiement sur Vercel & Render`);
    console.log(`==================================================\n`);
  });
}

module.exports = app;
