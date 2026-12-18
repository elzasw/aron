# ARON 2

New generation of **ARON** (Archiv online) — a public portal for presenting archival
records. The backend indexes archival presentation units (APU) in a search engine and
exposes a REST API consumed by a React SPA. Data is ingested from the separate
**Transfagent** application over a SOAP file-transfer interface.

License: [Apache-2.0](LICENSE).

## Modules

| Module | Purpose |
|---|---|
| `api` | TypeSpec contract of the portal API (`/api/v1`); emits the committed `openapi/aron-openapi-v1.yaml` |
| `aron-core` | Backend (Spring Boot library jar) |
| `aron-ui` | Portal UI (React + Vite + TypeScript + Fluent UI v9), packaged as a resource jar |
| `distribution` | Assembles the executable fat jar `distribution/target/aron.jar` (backend + UI); holds the `config/application.yml` template |
| `bundle` | Assembles the release bundle `bundle/target/aron-<version>.zip` (jar, configuration template, installation readme) |

## Prerequisites

- JDK 21
- Maven 3.9.x — or use the bundled wrapper (`mvnw.cmd` / `mvnw`), which needs only
  `JAVA_HOME`
- For running: PostgreSQL and Elasticsearch (`localhost:9200` by default; a plain
  installation — no analysis plugins required; tested against ES 9.x, the 8.x
  line works as well)

## Build

```
build.bat            # Windows: full build (clean install) of all modules
mvn.bat <goals>      # Windows: any Maven command, same toolchain
mvn install          # with your own toolchain on the PATH
```

`mvn.bat` is the general entry point: it sets up the toolchain and forwards
whatever you give it — `mvn.bat versions:set -DnewVersion=2.1.0-SNAPSHOT`,
`mvn.bat -pl api,aron-ui generate-sources` — and leaves the current directory
alone, so it works from inside a module too (`..\mvn.bat spring-boot:run -Pdev`
from `aron-core`). `build.bat` is the same wrapper with `clean install` fixed.

Both pick up a local toolchain from `set-env.bat` — copy
`set-env.bat.template` and point it at your JDK/Maven installs (the file is
gitignored; never commit machine paths). Without it the bundled wrapper
(`mvnw.cmd`) runs instead, which needs only `JAVA_HOME`.

The build produces the deployable artifact `distribution/target/aron.jar`.
No Node/npm is needed on the host: the `api` and `aron-ui` modules install their
own Node toolchain (into `<module>/.node`); the first build downloads it and the
npm dependencies (internet required).

## Run

Nothing deployment-specific is packaged into the jar: the application reads
`config/application.yml` **relative to its working directory**, and that file
points to the rest of the configuration. A deployment — and equally a local run
— is therefore a directory shaped like this:

```
<working directory>/
  config/
    application.yml        # main configuration; points to the files below
    types.yaml             # display / indexing model of description items
    searchConfig.yaml      # facets and search relevance
    pageTemplate.yaml      # portal name, localizations, menu, footer links
    news.yaml
    favoriteQueries.yaml
    resultLayout.yaml      # structured search results (optional)
    logo.svg               # branding: portal logo
    topImage.png           # branding: home-page image
    images/results/        # record and field icons of the result layout
```

`distribution/config/` holds this whole set as the **default Czech
configuration**: a commented `application.yml.template` plus reasonable defaults
for the display model (`types.yaml`), the search facets (`searchConfig.yaml`),
the structured-result layout with its record icons, and placeholder branding a
deployment replaces. A release bundles the directory as it is, and dev mode runs
on the same display model, facets and result layout, so the shipped defaults are
exercised rather than left to rot.

### Local run sandbox

For development, keep that directory in the repository root as `run/`. It is
gitignored in full: it holds your own configuration and the data the
application writes at runtime (file storage, tiles, a persisted search index),
none of which belongs in the repository. Several sandboxes side by side
(`run-small/`, `run-demo/`, …) are ignored too.

One-time setup:

```
xcopy /E /I distribution\config run\config
copy run\config\application.yml.template run\config\application.yml
```

That seeds the sandbox with the default configuration set - a complete and
working starting point; replace the branding and, once you have real data, the
display model and facets with the deployment's own. Then edit
`run\config\application.yml`; only one thing actually needs your attention:

- `spring.datasource.*` — your PostgreSQL connection.

The `config/...` paths and the data directories in the template are already
correct for this layout (they resolve against `run\`).
Run the deployable artifact from the sandbox:

```
cd run
java -jar ..\distribution\target\aron.jar
```

### Running from the IDE

Create a run configuration for `cz.aron.Application` whose **working directory
is the sandbox**:

| Setting | Value |
|---|---|
| Main class | `cz.aron.Application` |
| Working directory | `$PROJECT_DIR$\run` |
| Classpath of module | `aron-core` for backend work; `aron-distribution` to have the built SPA served by the backend exactly as the jar does |

The same from Maven:

```
cd aron-core
mvn spring-boot:run -Dspring-boot.run.workingDirectory=../run
```

> **Never create `aron-core/config/`.** Spring Boot ranks an external
> `application.yml` above the profile-specific `application-test.yml` from the
> classpath, so a configuration file there silently overrides the test overlay
> and points the whole test suite at your own database. `AbstractTest` pins
> `spring.config.location` to defend against it, but the rule stands: keep
> deployment configuration out of a module that has tests.

### Input directory (optional data input)

Setting `import.input-dir` makes the application import transfer folders from
that directory **at startup** — a file-based alternative to the Transfagent
upload, using the same internal import mechanism. One subdirectory = one
transfer (`apusrc-*.xml` or `dao-*.xml` descriptor + optional `files/`).
Unchanged transfers are skipped on restarts (content-hash journal in the
database); changed ones are re-imported; the input directory is never modified.
Within one scan, transfers import in lexicographic folder-name order — use a
numbering prefix (`01-...`, `02-...`) to control the initial-load order. Dev
mode uses this feature for its seed data.

## Dev mode — zero external services

For UI/new-API development and demos the whole stack can run without installing
anything (no PostgreSQL, no Elasticsearch):

```
cd aron-core
mvn spring-boot:run -Pdev
```

In-memory H2 (real Liquibase schema) + embedded Lucene search engine; sample archival
data from `aron-core/dev-data/` is imported through the real pipeline at startup.
Runs from the source tree (paths are relative to `aron-core/`). Limitation by
design: the old API's search endpoints bypass the search port and need a real
Elasticsearch — override `search.engine=elasticsearch` and
`spring.elasticsearch.uris` to develop against one.

## UI development

The portal UI (`aron-ui`) is a Vite + React SPA. For the edit–refresh loop it runs
on its own dev server with hot module replacement and proxies the API to a
running backend, so both sides restart independently.

### Starting it

Two processes, two terminals:

```
cd aron-core && mvn spring-boot:run -Pdev    # backend on :8080, zero external services
cd aron-ui && npm run dev                    # UI on :5173, proxies /api to :8080
```

Then open <http://localhost:5173>. Edits under `src/` reach the browser without a
reload, keeping the page state. A fresh clone needs one `mvn install` (or
`build.bat`) first — that installs the npm dependencies and generates the
TypeScript API client the UI imports.

Any backend on `:8080` will do — the dev mode above is the usual choice because
it needs nothing installed, but a full stack from the run sandbox (see
[Run](#run)) works the same way. If your backend listens elsewhere, change the
proxy target in `aron-ui/vite.config.ts`.

### The generated API client — built by Maven

The UI imports a TypeScript client generated from the committed contract
`api/openapi/aron-openapi-v1.yaml` into `aron-ui/src/api/generated` (gitignored,
never hand-edited). **Maven generates it**, using the same
`openapi-generator-maven-plugin` and the same version that generates the server
interfaces: openapi-generator is a Java tool, and its npm wrapper would insist on
finding `java` on the `PATH`. The npm scripts therefore need no JVM at all — any
`mvn install` (or `build.bat`) prepares the client, and the dev loop afterwards
is pure Node.

Skip that step and `vite`/`tsc` report `src/api/generated` as an unresolved
import \u2014 run the Maven build, not an npm script.

After changing the contract, regenerate before restarting the dev server:

```
mvn -pl api,aron-ui generate-sources   # TypeSpec -> YAML -> TypeScript client
```

When only the YAML changed, `mvn -pl aron-ui generate-sources` alone takes
seconds. The backend's server interfaces come from the same YAML, so restart the
backend as well.

### npm on the host

`npm run dev` needs an npm on the host (Node ≥ 20). If you would rather not
install one, use the Node the Maven build already downloaded into
`aron-ui\.node\node` — its version is pinned in the root pom and matches the
build image:

```
cd aron-ui
.node\node\npm.cmd run dev
```

In a fresh clone the dependencies have to be installed first: `npm install`, or
simply any `mvn install` of the module, which does it in `generate-resources`.

### What the dev server covers — and what it does not

- **Only `/api/**` is proxied** to `http://localhost:8080` (`vite.config.ts`) —
  the new `/api/v1` and the old `/api/aron` alike, which also covers the images
  the UI reads through the API (logo, top image). Everything else, including
  deep links into SPA routes, is served by Vite itself.
- **No deployment prefix.** The dev page is the plain `index.html` from the
  sources, without the shell tokens, so `window.serverContextPath` is absent and
  the effective prefix is empty. Subpath deployment is therefore not exercised
  here — verify it against the built artifact (`SubpathServingTest` pins it as
  well).
- **The built shell cannot be served statically.** `dist/index.html` carries the
  `__CONTEXT_PATH_*__`, `__PAGE_TITLE__` and `__PAGE_LANG__` tokens that
  `IndexController` substitutes per request, so `vite preview` (or any plain file
  server) leaves them unsubstituted. To see the real build, run it through the
  backend: `mvn install` and then the jar, or an IDE configuration with the
  `aron-distribution` classpath.

### Checks before committing

```
cd aron-ui
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint incl. jsx-a11y; warnings fail too
npm test             # vitest + jsdom, one-shot
npm run test:watch   # the same suite in watch mode while developing
```

`mvn install` runs the lint and the tests in its `test` phase, so a plain build
applies the same gate; `-DskipTests` skips both suites.

## Development

- REST API is spec-first: TypeSpec in `api/` for the new `/api/v1` (committed
  OpenAPI YAML), frozen `aron-core/src/main/resources/openapi/*.yaml` for the
  old API → generated interfaces/clients (never edit generated code).
- DB schema changes go through Liquibase changelogs.
- Tests run without external services: `mvn test` needs no PostgreSQL,
  Elasticsearch, or Docker.
  They are also isolated from any configuration in the working directory, so a
  local run sandbox can never influence a test run.

### Versions and releases

`main` carries the frozen placeholder version `2.0-SNAPSHOT` and is never
released. Each version line lives on its own branch — `release-2.0.x` for the
2.0.x releases — and only there does the pom version move (`2.0.0-SNAPSHOT` →
tag `aron-2.0.0` → `2.0.1-SNAPSHOT`). Keeping main's version fixed means
merging main into a release branch never conflicts on it, and no release
bookkeeping ever lands on main.

Releases are cut by `maven-release-plugin` from the release branch, run by the
build pipeline rather than locally. A release publishes exactly one artifact: the
bundle `aron-<version>.zip` (executable jar, configuration template,
installation readme). The module jars are internal to the build and are not
published — the fat jar reaches a deployment inside the bundle. The Sphinx
administrator documentation is not in the bundle: the pipeline builds it from
the same branch (`build-doc`), so a release line's documentation is its branch's
`doc/`, and publishes it at `https://docs.lightcomp.cz/aron/<edition>/` — the
version line for a release branch (`2.0`), `main` for the development state.
Every change an administrator or an
integrator can notice adds an entry to the changelog
(`doc/source/release-notes/changelog.rst`) in the same commit, under
*Unreleased*; cutting a release renames that heading to the version and its
date (CLAUDE.md, "Documentation").
The pipeline supplies the Git URL (`-Daron.scm.url`, which is why
`<scm>` reads that property and is empty here) and the target repository
(`-DaltDeploymentRepository`, which is why there is no `distributionManagement`)
— this repository holds no deployment coordinates of its own.

### Optional Elasticsearch integration tests

The search layer has an additional, **optional** test set that runs the search
contract against a real Elasticsearch:

```
mvn verify -Pes-it
```

No installation is required — the profile downloads the official Elasticsearch
distribution (cached after the first run), starts it as a local process on port
19200 (a development ES on 9200 does not collide), runs the `*IT` tests and
stops it again. No Docker involved. The default build never touches
Elasticsearch. Details: `doc-design/search-port.md`.

An already installed distribution is used as it is: point `-Des.home` at it and
the profile skips the download and the extraction, and neither deletes nor
modifies the installation. That is how CI runs it (from a prepared image), and it
works the same for a local ES you want to keep.
