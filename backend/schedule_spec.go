package main

import _ "embed"

//go:embed schedule_spec.md
var scheduleSpecMarkdown string

//go:embed schedule_example.json
var scheduleExampleJSON []byte
