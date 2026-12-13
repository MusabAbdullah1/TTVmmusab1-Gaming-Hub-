const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = process.cwd();
const engineRoot = path.join(root, "apps/api/src/games/engine");
const apiRoot = path.join(root, "apps/api/src");
const testRoot = path.join(root, "apps/api/test");
const schemaPath = path.join(root, "packages/database/prisma/schema.prisma");
const outputPath = path.join(root, "docs/ENGINE_AUDIT.md");

const findings = [];
const files = [];
const classes = [];
const commands = new Map();
const events = new Map();
const moduleRegistrations = [];
const tests = [];
const gameModules = [];
const testCoverage = new Map();

function walk(dir) {
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (["node_modules", "dist", ".git", "coverage"].includes(entry.name)) {
        return [];
      }
      return walk(full);
    }

    return entry.isFile() && /\.(ts|tsx|js|cjs)$/.test(entry.name)
      ? [full]
      : [];
  });
}

function relative(file) {
  return path.relative(root, file).replace(/\\/g, "/");
}

function addFinding(level, area, message, file = "") {
  findings.push({ level, area, message, file });
}

function lineOf(node, source) {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function getPropertyName(node) {
  if (!node) return null;

  if (ts.isIdentifier(node) || ts.isStringLiteral(node)) {
    return node.text;
  }

  return null;
}

function getArrayElements(property) {
  if (!property || !ts.isPropertyAssignment(property)) return null;
  if (!ts.isArrayLiteralExpression(property.initializer)) return null;

  return property.initializer.elements;
}

function findObjectProperty(object, name) {
  if (!object || !ts.isObjectLiteralExpression(object)) return null;

  return object.properties.find(property =>
    ts.isPropertyAssignment(property) &&
    getPropertyName(property.name) === name
  ) || null;
}

function resolveProviderName(node) {
  if (!node) return null;

  if (ts.isIdentifier(node)) return node.text;

  if (ts.isCallExpression(node)) {
    return node.expression.getText();
  }

  if (ts.isObjectLiteralExpression(node)) {
    const provide = findObjectProperty(node, "provide");
    return provide ? provide.initializer.getText() : null;
  }

  return null;
}

function inspectModule(node, file, source) {
  if (!ts.isDecorator(node) || !ts.isCallExpression(node.expression)) return;

  const call = node.expression;
  if (call.expression.getText() !== "Module") return;

  const metadata = call.arguments[0];
  if (!metadata || !ts.isObjectLiteralExpression(metadata)) return;

  const providersProperty = findObjectProperty(metadata, "providers");
  const exportsProperty = findObjectProperty(metadata, "exports");

  const providerElements = getArrayElements(providersProperty);
  const exportElements = getArrayElements(exportsProperty);

  const providers = providerElements
    ? providerElements.map(resolveProviderName).filter(Boolean)
    : [];

  const exports = exportElements
    ? exportElements.map(resolveProviderName).filter(Boolean)
    : [];

  const emptyTokens = [];

  if (providerElements) {
    for (const element of providerElements) {
      if (!ts.isObjectLiteralExpression(element)) continue;

      const provide = findObjectProperty(element, "provide");
      const useValue = findObjectProperty(element, "useValue");

      if (
        provide &&
        useValue &&
        ts.isArrayLiteralExpression(useValue.initializer) &&
        useValue.initializer.elements.length === 0
      ) {
        emptyTokens.push(provide.initializer.getText());
      }
    }
  }

  moduleRegistrations.push({
    file,
    line: lineOf(node, source),
    providers,
    exports,
    emptyTokens
  });
}

function visit(node, file, source, sourceText) {
  if (ts.isClassDeclaration(node) && node.name) {
    const methods = node.members
      .filter(ts.isMethodDeclaration)
      .map(method => getPropertyName(method.name))
      .filter(Boolean);

    const heritage = node.heritageClauses
      ? node.heritageClauses.flatMap(clause =>
          clause.types.map(type => type.expression.getText())
        )
      : [];

    const record = {
      name: node.name.text,
      file,
      line: lineOf(node, source),
      methods,
      heritage
    };

    classes.push(record);

    if (heritage.some(name => name.endsWith("GameModule"))) {
      gameModules.push(record);
    }
  }

  if (ts.isDecorator(node)) {
    inspectModule(node, file, source);
  }

  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression)
  ) {
    const enumName = node.expression.text;
    const member = node.name.text;

    if (enumName === "EngineCommandType") {
      if (!commands.has(member)) commands.set(member, []);
      commands.get(member).push({ file, line: lineOf(node, source) });
    }

    if (enumName === "MatchEventType") {
      if (!events.has(member)) events.set(member, []);
      events.get(member).push({ file, line: lineOf(node, source) });
    }
  }

  if (ts.isImportDeclaration(node) && file.startsWith("apps/api/test/")) {
    const moduleName = node.moduleSpecifier.text;

    if (moduleName.includes("engine") || moduleName.includes("games")) {
      const imported = node.importClause?.namedBindings;

      if (imported && ts.isNamedImports(imported)) {
        for (const item of imported.elements) {
          const name = item.name.text;
          testCoverage.set(name, (testCoverage.get(name) || 0) + 1);
        }
      }
    }
  }

  ts.forEachChild(node, child =>
    visit(child, file, source, sourceText)
  );
}

if (!fs.existsSync(engineRoot)) {
  console.error("Engine directory not found:", engineRoot);
  process.exit(1);
}

const engineFiles = walk(engineRoot);
const apiFiles = walk(apiRoot);
const testFiles = walk(testRoot);
const allFiles = [...new Set([...apiFiles, ...testFiles])];

for (const file of allFiles) {
  const sourceText = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.Latest,
    true
  );

  const fileName = relative(file);

  files.push({
    file: fileName,
    bytes: Buffer.byteLength(sourceText),
    lines: sourceText.split(/\r?\n/).length
  });

  visit(source, fileName, source, sourceText);

  if (/\.(test|spec)\.(ts|tsx|js|cjs)$/.test(file)) {
    tests.push(fileName);
  }

  const markers = sourceText.match(/\b(TODO|FIXME|XXX)\b/g) || [];

  if (markers.length) {
    addFinding(
      "REVIEW",
      "Code markers",
      `${markers.length} TODO/FIXME/XXX marker(s)`,
      fileName
    );
  }

  if (/throw new Error\(["'`](?:Not implemented|TODO|Coming soon)/i.test(sourceText)) {
    addFinding(
      "REVIEW",
      "Implementation",
      "Explicit not-implemented error detected",
      fileName
    );
  }
}

const enumValues = new Map();

for (const file of engineFiles) {
  const sourceText = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.Latest,
    true
  );

  function inspectEnums(node) {
    if (ts.isEnumDeclaration(node)) {
      const values = node.members.map(member => {
        const initializer = member.initializer;
        return initializer && ts.isStringLiteral(initializer)
          ? initializer.text
          : getPropertyName(member.name);
      }).filter(Boolean);

      enumValues.set(node.name.text, values);
    }

    ts.forEachChild(node, inspectEnums);
  }

  inspectEnums(source);
}

for (const value of enumValues.get("EngineCommandType") || []) {
  if (!commands.has(value)) {
    addFinding(
      "REVIEW",
      "Commands",
      `No executable EngineCommandType.${value} reference was detected.`
    );
  }
}

for (const value of enumValues.get("MatchEventType") || []) {
  if (!events.has(value)) {
    addFinding(
      "REVIEW",
      "Events",
      `No executable MatchEventType reference was detected for ${value}.`
    );
  }
}

const engineServiceClasses = classes.filter(item =>
  item.file.startsWith("apps/api/src/games/engine/") &&
  item.file.endsWith(".service.ts")
);

const gamesModule = moduleRegistrations.filter(item =>
  item.file.endsWith("games.module.ts")
);

for (const module of gamesModule) {
  for (const service of engineServiceClasses) {
    if (!module.providers.includes(service.name)) {
      addFinding(
        "REVIEW",
        "Dependency Injection",
        `Engine service ${service.name} is not registered in GamesModule providers.`,
        service.file
      );
    }
  }

  for (const token of module.emptyTokens) {
    if (token.includes("MATCH_EVENT_HANDLERS")) {
      addFinding(
        "CONFIRMED",
        "Event Processing",
        "MATCH_EVENT_HANDLERS is registered with an empty array. No event handlers are registered.",
        module.file
      );
    }

    if (token.includes("GAME_MODULES")) {
      addFinding(
        "INTENTIONAL",
        "Game Modules",
        "GAME_MODULES is empty. This is expected until concrete game modules are implemented.",
        module.file
      );
    }
  }
}

if (gamesModule.length === 0) {
  addFinding(
    "REVIEW",
    "Dependency Injection",
    "GamesModule metadata was not detected."
  );
}

const handlerFiles = apiFiles.filter(file =>
  /handler/i.test(path.basename(file)) &&
  !file.endsWith("event-handler.types.ts") &&
  !file.endsWith("event-handler.registry.ts")
);

if (handlerFiles.length === 0) {
  addFinding(
    "CONFIRMED",
    "Event Processing",
    "No concrete event-handler source files were discovered."
  );
}

if (gameModules.length === 0) {
  addFinding(
    "INTENTIONAL",
    "Game Modules",
    "No concrete classes implementing GameModule were discovered. Game modules are still pending."
  );
}

const schedulerFiles = apiFiles.filter(file => {
  const text = fs.readFileSync(file, "utf8");

  return (
    /@Cron\s*\(/.test(text) ||
    /@Interval\s*\(/.test(text) ||
    /setInterval\s*\(/.test(text) ||
    /ScheduleModule\.forRoot/.test(text)
  );
});

if (schedulerFiles.length === 0) {
  addFinding(
    "REVIEW",
    "Outbox",
    "No scheduler mechanism was detected. Verify how OutboxDispatcherService is triggered."
  );
}

const recoveryFiles = apiFiles.filter(file =>
  /(recovery|recover|reconnect-expir|lease)/i.test(path.basename(file))
);

const prisma = fs.existsSync(schemaPath)
  ? fs.readFileSync(schemaPath, "utf8")
  : "";

const prismaModels = [
  ...prisma.matchAll(/^model\s+(\w+)\s*\{/gm)
].map(match => match[1]);

const prismaEnums = [
  ...prisma.matchAll(/^enum\s+(\w+)\s*\{/gm)
].map(match => match[1]);

if (!prisma) {
  addFinding("ERROR", "Database", "Prisma schema file was not found.");
}

const commandValues = enumValues.get("EngineCommandType") || [];
const eventValues = enumValues.get("MatchEventType") || [];

const report = [];

report.push("# Game Engine Implementation Audit");
report.push("");
report.push(`Generated: ${new Date().toISOString()}`);
report.push("");
report.push("> Static AST inspection. This report does not execute tests, connect to the database, apply migrations, or prove runtime correctness.");
report.push("");
report.push("## 1. Overview");
report.push("");
report.push(`- Engine source files: **${engineFiles.length}**`);
report.push(`- API source files: **${apiFiles.length}**`);
report.push(`- Engine service classes: **${engineServiceClasses.length}**`);
report.push(`- Concrete GameModule implementations: **${gameModules.length}**`);
report.push(`- Test files discovered: **${tests.length}**`);
report.push(`- Prisma models: **${prismaModels.length}**`);
report.push(`- Prisma enums: **${prismaEnums.length}**`);
report.push(`- Findings: **${findings.length}**`);
report.push("");

report.push("## 2. Engine command implementation map");
report.push("");
report.push("| Command | References | Source locations |");
report.push("|---|---:|---|");

for (const command of commandValues.sort()) {
  const refs = commands.get(command) || [];
  const locations = refs.length
    ? refs.map(ref => `\`${ref.file}:${ref.line}\``).join(", ")
    : "No executable reference detected";

  report.push(`| \`${command}\` | ${refs.length} | ${locations} |`);
}

report.push("");
report.push("> A reference indicates usage, not proof that the full command lifecycle is implemented.");
report.push("");

report.push("## 3. Match event producer map");
report.push("");
report.push("| Event | References | Source locations |");
report.push("|---|---:|---|");

for (const event of eventValues.sort()) {
  const refs = events.get(event) || [];
  const locations = refs.length
    ? refs.map(ref => `\`${ref.file}:${ref.line}\``).join(", ")
    : "No executable reference detected";

  report.push(`| \`${event}\` | ${refs.length} | ${locations} |`);
}

report.push("");
report.push("## 4. NestJS module registration");
report.push("");

for (const module of moduleRegistrations) {
  report.push(`### ${module.file}`);
  report.push("");
  report.push(`- Providers: ${module.providers.map(name => `\`${name}\``).join(", ") || "None detected"}`);
  report.push(`- Exports: ${module.exports.map(name => `\`${name}\``).join(", ") || "None detected"}`);
  report.push(`- Empty array tokens: ${module.emptyTokens.map(name => `\`${name}\``).join(", ") || "None detected"}`);
  report.push("");
}

report.push("## 5. GameModule contract implementation");
report.push("");

const contractPath = path.join(engineRoot, "contracts/game-module.contract.ts");

if (fs.existsSync(contractPath)) {
  const contractText = fs.readFileSync(contractPath, "utf8");
  const contractSource = ts.createSourceFile(
    contractPath,
    contractText,
    ts.ScriptTarget.Latest,
    true
  );

  let requiredMethods = [];

  function findGameModuleContract(node) {
    if (ts.isInterfaceDeclaration(node) && node.name.text === "GameModule") {
      requiredMethods = node.members
        .filter(ts.isMethodSignature)
        .map(member => getPropertyName(member.name))
        .filter(Boolean);
    }

    ts.forEachChild(node, findGameModuleContract);
  }

  findGameModuleContract(contractSource);

  report.push(`Required methods: ${requiredMethods.map(name => `\`${name}\``).join(", ")}`);
  report.push("");

  if (gameModules.length === 0) {
    report.push("No concrete implementations detected. This is a pending game-module task, not a failure of the shared engine.");
  } else {
    for (const implementation of gameModules) {
      const missing = requiredMethods.filter(name =>
        !implementation.methods.includes(name)
      );

      report.push(`### ${implementation.name}`);
      report.push(`- File: \`${implementation.file}\``);
      report.push(`- Missing methods detected: ${missing.length ? missing.join(", ") : "None"}`);
      report.push("");
    }
  }
} else {
  report.push("GameModule contract file not found.");
}

report.push("");
report.push("## 6. Event handler discovery");
report.push("");

report.push(handlerFiles.length
  ? handlerFiles.map(file => `- \`${relative(file)}\``).join("\n")
  : "No concrete handler files discovered.");

report.push("");
report.push("The registry class alone does not process events. Concrete handlers must be registered and connected to the dispatcher.");
report.push("");

report.push("## 7. Scheduler and recovery discovery");
report.push("");
report.push("### Scheduler candidates");
report.push(schedulerFiles.length
  ? schedulerFiles.map(file => `- \`${relative(file)}\``).join("\n")
  : "No scheduler candidates detected.");
report.push("");
report.push("### Recovery candidates");
report.push(recoveryFiles.length
  ? recoveryFiles.map(file => `- \`${relative(file)}\``).join("\n")
  : "No recovery-named files detected.");
report.push("");

report.push("## 8. Test discovery and imported engine symbols");
report.push("");

report.push(tests.length
  ? tests.map(file => `- \`${file}\``).join("\n")
  : "No test files detected.");

report.push("");
report.push("### Imported symbols in tests");
report.push("");

for (const [name, count] of [...testCoverage.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  report.push(`- \`${name}\`: ${count} test import(s)`);
}

report.push("");
report.push("> Import discovery is not test coverage. Tests are not executed by this audit.");
report.push("");

report.push("## 9. Prisma inventory");
report.push("");
report.push("### Models");
report.push(prismaModels.length
  ? prismaModels.map(name => `- \`${name}\``).join("\n")
  : "No models detected.");
report.push("");
report.push("### Enums");
report.push(prismaEnums.length
  ? prismaEnums.map(name => `- \`${name}\``).join("\n")
  : "No enums detected.");
report.push("");

report.push("## 10. Findings");
report.push("");

const levels = ["CONFIRMED", "REVIEW", "INTENTIONAL", "ERROR"];

for (const level of levels) {
  const group = findings.filter(item => item.level === level);

  if (!group.length) continue;

  report.push(`### ${level}`);
  report.push("");

  for (const finding of group) {
    report.push(`- ${finding.area}: ${finding.message}${finding.file ? ` (\`${finding.file}\`)` : ""}`);
  }

  report.push("");
}

if (findings.length === 0) {
  report.push("No automatic findings. Manual review remains necessary.");
}

report.push("");
report.push("## 11. Engine source inventory");
report.push("");

for (const file of files
  .filter(item => item.file.startsWith("apps/api/src/games/engine/"))
  .sort((a, b) => a.file.localeCompare(b.file))) {
  report.push(`- \`${file.file}\` — ${file.lines} lines, ${file.bytes} bytes`);
}

report.push("");
report.push("## 12. Limitations");
report.push("");
report.push("- AST references do not prove correct business behavior.");
report.push("- Command orchestration may be implemented through shared services.");
report.push("- Scheduler detection is heuristic and may miss external workers.");
report.push("- Test imports do not prove assertions or coverage.");
report.push("- Prisma inventory does not inspect the live database.");
report.push("- Transaction safety, concurrency, authorization, and crash recovery require dedicated tests and code review.");
report.push("");

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, report.join("\n") + "\n", "utf8");

console.log("Engine audit report created:", relative(outputPath));
console.log(`Scanned ${files.length} source files.`);
console.log(`Commands discovered: ${commandValues.length}`);
console.log(`Events discovered: ${eventValues.length}`);
console.log(`GameModule implementations: ${gameModules.length}`);
console.log(`Test files discovered: ${tests.length}`);
console.log(`Findings: ${findings.length}`);
