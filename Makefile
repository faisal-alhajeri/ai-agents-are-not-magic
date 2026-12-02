.DEFAULT_GOAL := run

DEMO_PATH := $(filter-out run,$(MAKECMDGOALS))

.PHONY: run
run:
	@if [ "$(words $(DEMO_PATH))" -ne 1 ]; then \
		printf '%s\n' 'Error: usage: make run demos/<demo-name>/'; \
		exit 1; \
	fi
	@if [ ! -d "$(DEMO_PATH)" ]; then \
		printf '%s\n' 'Error: demo directory not found: $(DEMO_PATH)'; \
		exit 1; \
	fi
	@if [ ! -f "$(DEMO_PATH)/Makefile" ]; then \
		printf '%s\n' 'Error: demo Makefile not found: $(DEMO_PATH)/Makefile'; \
		exit 1; \
	fi
	+$(MAKE) -C "$(DEMO_PATH)" run

ifneq ($(filter run,$(MAKECMDGOALS)),)
.PHONY: $(DEMO_PATH)
$(DEMO_PATH): run
	@:
endif
