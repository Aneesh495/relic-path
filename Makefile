SHELL := /bin/bash
NODE ?= node
PORT ?= 4173
LEVEL ?= quick
MODE ?= frame
POLICY ?= avoid
SECONDS_TO_RUN ?= 86400
BUNDLE ?= .evidence/$(LEVEL)
TRACE ?= .evidence/expedition-demo.json
SOAK_OUT ?= .evidence/soak-$(MODE)-$(POLICY).json

.PHONY: bootstrap doctor build test play demo bench stress routes map-matrix acceptance verify verify-run docs soak browser release prove
bootstrap: doctor
doctor:
	@$(NODE) -e 'const major = +process.versions.node.split(".")[0]; if (major < 22) throw Error("Node 22+ required"); console.log("Node " + process.version + " · " + process.platform + " / " + process.arch)'
	@command -v git
	@command -v tar
build:
	$(NODE) tools/build.mjs
test:
	$(NODE) --test tests/*.test.mjs
play:
	$(NODE) tools/server.mjs --port "$(PORT)"
demo:
	$(NODE) tools/demo.mjs --out "$(TRACE)"
bench:
	$(NODE) tools/calibrate.mjs
stress:
	$(NODE) tools/campaign.mjs --level "$(LEVEL)" --out "$(BUNDLE)"
routes:
	$(MAKE) stress LEVEL=full BUNDLE=.evidence/routes
	$(MAKE) verify LEVEL=full BUNDLE=.evidence/routes
map-matrix:
	@$(NODE) tools/map-matrix.mjs
acceptance:
	$(MAKE) test prove
	$(MAKE) stress LEVEL=full BUNDLE=.evidence/acceptance
	$(MAKE) stress LEVEL=quick BUNDLE=.evidence/negative-source
	$(NODE) tools/negative.mjs --input .evidence/negative-source
	$(MAKE) bench demo
verify:
	$(NODE) tools/verify.mjs --bundle "$(BUNDLE)"
verify-run:
	$(NODE) tools/verify.mjs "$(TRACE)"
docs:
	@for src in docs/diagrams/*.dot; do dot -Tsvg "$$src" -o "$${src%.dot}.svg"; done
prove:
	$(NODE) tools/prove.mjs
soak:
	$(NODE) tools/soak.mjs --mode "$(MODE)" --policy "$(POLICY)" --seconds "$(SECONDS_TO_RUN)" --out "$(SOAK_OUT)"
browser:
	$(NODE) tools/browser.mjs --port "$(PORT)" --matrix
release:
	bash tools/release-pack.sh
