async function main() {
const { default: fs } = await import("node:fs");
const { default: path } = await import("node:path");

const actionsDir = path.join(__dirname, "../server/actions");
const filesToPatch = [
  "categories.ts",
  "coupons.ts",
  "deals.ts",
  "menu.ts",
  "live-orders.ts",
  "finance.ts",
  "shifts.ts",
  "settings.ts"
];

let totalPatched = 0;

for (const file of filesToPatch) {
  const filePath = path.join(actionsDir, file);
  if (!fs.existsSync(filePath)) continue;

  let content = fs.readFileSync(filePath, "utf-8");
  let modified = false;

  // Ensure 'and' is imported from drizzle-orm
  if (!content.includes("and,") && !content.includes("{ and") && !content.includes(", and }")) {
    content = content.replace(/import \{([^}]+)\} from "drizzle-orm";/, (match, p1) => {
      if (!p1.includes("and")) {
        modified = true;
        return `import {${p1}, and} from "drizzle-orm";`;
      }
      return match;
    });
  }

  const patterns = [
    {
      // Match exactly .where(eq(TABLE.id, VAR)) or similar
      regex: /\.where\(\s*eq\(\s*(categories|coupons|deals|menuItems|orders|storeSettings|registerShifts)\.([a-zA-Z0-9_]+),\s*([^)]+)\s*\)\s*\)/g,
      replace: (match, table, column, value) => {
        return `.where(and(eq(${table}.${column}, ${value}), eq(${table}.restaurantId, session.restaurantId)))`;
      }
    }
  ];

  for (const p of patterns) {
    const originalContent = content;
    content = content.replace(p.regex, p.replace);
    if (content !== originalContent) {
      modified = true;
    }
  }

  if (modified) {
    fs.writeFileSync(filePath, content, "utf-8");
    console.log(`Patched ${file}`);
    totalPatched++;
  }
}

console.log(`Total files patched: ${totalPatched}`);
}

main().catch((error) => {
  console.error("Failed to patch CRUD actions:", error);
  process.exitCode = 1;
});
