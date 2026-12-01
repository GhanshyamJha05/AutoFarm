package main

import (
	"fmt"
	"strconv"
	"strings"
)

// MiniSim tracks the state of the farm and drone during server-side replay re-simulation.
type MiniSim struct {
	gridSize       int
	droneX         int
	droneY         int
	droneFacing    string
	tiles          map[string]*TileState
	inventory      map[string]int
	ticks          int
	maxTicks       int
	costMove       int
	costPlant      int
	costHarvest    int
	costTill       int
	costWater      int
	costSwap       int
	variables      map[string]any
}

type TileState struct {
	soil     string // "grass", "tilled", "hydrated"
	crop     string // "", "hay", "carrot", etc.
	growth   int    // 0 to 100
	isMature bool
}

func NewMiniSim(gridSize int) *MiniSim {
	tiles := make(map[string]*TileState)
	for y := 0; y < gridSize; y++ {
		for x := 0; x < gridSize; x++ {
			tiles[coordKey(x, y)] = &TileState{
				soil:     "grass",
				crop:     "",
				growth:   0,
				isMature: false,
			}
		}
	}

	return &MiniSim{
		gridSize:    gridSize,
		droneX:      0,
		droneY:      0,
		droneFacing: "north",
		tiles:       tiles,
		inventory:   make(map[string]int),
		ticks:       0,
		maxTicks:    5_000_000,
		costMove:    200,
		costPlant:   200,
		costHarvest: 200,
		costTill:    150,
		costWater:   150,
		costSwap:    250,
		variables:   make(map[string]any),
	}
}

func coordKey(x, y int) string {
	return strconv.Itoa(x) + "," + strconv.Itoa(y)
}

func (s *MiniSim) advanceTicks(t int) {
	s.ticks += t
	if s.ticks > s.maxTicks {
		return
	}
	cycles := t / 500
	if cycles > 0 {
		for _, tile := range s.tiles {
			if tile.crop != "" && !tile.isMature {
				mult := 1
				if tile.crop == "hay" {
					mult = 2
				}
				tile.growth += cycles * 25 * mult
				if tile.growth >= 100 {
					tile.isMature = true
					tile.growth = 100
				}
			}
		}
	}
}

func (s *MiniSim) tileAt(x, y int) *TileState {
	return s.tiles[coordKey(((x%s.gridSize)+s.gridSize)%s.gridSize, ((y%s.gridSize)+s.gridSize)%s.gridSize)]
}

func (s *MiniSim) Move(direction string) {
	s.advanceTicks(s.costMove)
	s.droneFacing = direction
	switch direction {
	case "north":
		s.droneY = ((s.droneY - 1) % s.gridSize + s.gridSize) % s.gridSize
	case "south":
		s.droneY = (s.droneY + 1) % s.gridSize
	case "east":
		s.droneX = (s.droneX + 1) % s.gridSize
	case "west":
		s.droneX = ((s.droneX - 1) % s.gridSize + s.gridSize) % s.gridSize
	}
}

func (s *MiniSim) Till() {
	s.advanceTicks(s.costTill)
	tile := s.tileAt(s.droneX, s.droneY)
	if tile != nil {
		tile.soil = "tilled"
		tile.crop = ""
	}
}

func (s *MiniSim) Water() {
	s.advanceTicks(s.costWater)
	tile := s.tileAt(s.droneX, s.droneY)
	if tile != nil && tile.soil == "tilled" {
		tile.soil = "hydrated"
	}
}

func (s *MiniSim) Plant(crop string) bool {
	s.advanceTicks(s.costPlant)
	tile := s.tileAt(s.droneX, s.droneY)
	if tile == nil || tile.crop != "" {
		return false
	}
	if crop != "hay" && tile.soil == "grass" {
		return false
	}
	tile.crop = crop
	tile.growth = 0
	tile.isMature = false
	return true
}

func (s *MiniSim) Harvest() bool {
	s.advanceTicks(s.costHarvest)
	tile := s.tileAt(s.droneX, s.droneY)
	if tile == nil || tile.crop == "" || !tile.isMature {
		return false
	}
	s.inventory[tile.crop]++
	tile.crop = ""
	tile.growth = 0
	tile.isMature = false
	return true
}

func (s *MiniSim) Swap(direction string) bool {
	s.advanceTicks(s.costSwap)
	offset := getDirectionOffset(direction)
	targetTile := s.tileAt(s.droneX+offset.dx, s.droneY+offset.dy)
	currentTile := s.tileAt(s.droneX, s.droneY)
	if currentTile == nil || targetTile == nil {
		return false
	}
	currentTile.crop, targetTile.crop = targetTile.crop, currentTile.crop
	return true
}

func (s *MiniSim) CanHarvest() bool {
	tile := s.tileAt(s.droneX, s.droneY)
	return tile != nil && tile.crop != "" && tile.isMature
}

func (s *MiniSim) GetTileType() string {
	tile := s.tileAt(s.droneX, s.droneY)
	if tile == nil {
		return "grass"
	}
	return tile.soil
}

func (s *MiniSim) GetCropState() map[string]any {
	tile := s.tileAt(s.droneX, s.droneY)
	if tile == nil || tile.crop == "" {
		return nil
	}
	return map[string]any{
		"type":        tile.crop,
		"growth":      tile.growth,
		"is_mature":   tile.isMature,
		"water_level": tile.growth,
	}
}

func (s *MiniSim) GetPosition() [2]int {
	return [2]int{s.droneX, s.droneY}
}

func (s *MiniSim) Measure() int {
	tile := s.tileAt(s.droneX, s.droneY)
	if tile == nil || tile.crop == "" {
		return 0
	}
	return tile.growth
}

func (s *MiniSim) GetFarmSize() int {
	return s.gridSize
}

// ---- Mini interpreter for the drone DSL ----

// stmt is a statement in the simple DSL.
type stmt interface {
	execute(s *MiniSim) error
}

// blockStmt is a sequence of statements.
type blockStmt struct {
	stmts []stmt
}

func (b *blockStmt) execute(s *MiniSim) error {
	for _, st := range b.stmts {
		if err := st.execute(s); err != nil {
			return err
		}
	}
	return nil
}

// assignStmt: name = expr
type assignStmt struct {
	name string
	expr expr
}

func (a *assignStmt) execute(s *MiniSim) error {
	v, err := a.expr.eval(s)
	if err != nil {
		return err
	}
	s.variables[a.name] = v
	return nil
}

// exprStmt: bare expression (e.g. a function call used as statement)
type exprStmt struct {
	expr expr
}

func (e *exprStmt) execute(s *MiniSim) error {
	_, err := e.expr.eval(s)
	return err
}

// ifStmt: if cond: block [elif cond: block]* [else: block]
type ifStmt struct {
	conditions []expr
	bodies     []*blockStmt
	elseBody   *blockStmt
}

func (i *ifStmt) execute(s *MiniSim) error {
	for idx, cond := range i.conditions {
		v, err := cond.eval(s)
		if err != nil {
			return err
		}
		if isTruthy(v) {
			return i.bodies[idx].execute(s)
		}
	}
	if i.elseBody != nil {
		return i.elseBody.execute(s)
	}
	return nil
}

// whileStmt: while cond: block
type whileStmt struct {
	cond expr
	body *blockStmt
}

func (w *whileStmt) execute(s *MiniSim) error {
	iterations := 0
	for {
		if iterations > 100_000 {
			return fmt.Errorf("while loop exceeded iteration cap (possible infinite loop)")
		}
		v, err := w.cond.eval(s)
		if err != nil {
			return err
		}
		if !isTruthy(v) {
			return nil
		}
		if err := w.body.execute(s); err != nil {
			return err
		}
		iterations++
	}
}

// forStmt: for name in range(...): block
type forStmt struct {
	name        string
	rangeExpr   expr
	body        *blockStmt
}

func (f *forStmt) execute(s *MiniSim) error {
	items, err := f.rangeExpr.eval(s)
	if err != nil {
		return err
	}
	arr, ok := items.([]any)
	if !ok {
		return fmt.Errorf("range() must return a list")
	}
	for _, item := range arr {
		s.variables[f.name] = item
		if err := f.body.execute(s); err != nil {
			return err
		}
	}
	return nil
}

// passStmt: no-op
type passStmt struct{}

func (p *passStmt) execute(s *MiniSim) error { return nil }

// ---- expressions ----

type expr interface {
	eval(s *MiniSim) (any, error)
}

// literalExpr: number, string, bool, None
type literalExpr struct {
	value any
}

func (l *literalExpr) eval(s *MiniSim) (any, error) {
	return l.value, nil
}

// identifierExpr: variable reference
type identifierExpr struct {
	name string
}

func (i *identifierExpr) eval(s *MiniSim) (any, error) {
	if v, ok := s.variables[i.name]; ok {
		return v, nil
	}
	return nil, fmt.Errorf("name '%s' is not defined", i.name)
}

// callExpr: func(args...)
type callExpr struct {
	funcName string
	args     []expr
}

func (c *callExpr) eval(s *MiniSim) (any, error) {
	// Evaluate args
	var argVals []any
	for _, a := range c.args {
		v, err := a.eval(s)
		if err != nil {
			return nil, err
		}
		argVals = append(argVals, v)
	}

	switch c.funcName {
	case "move":
		if len(argVals) != 1 {
			return nil, fmt.Errorf("move() takes exactly 1 argument")
		}
		dir, ok := argVals[0].(string)
		if !ok {
			return nil, fmt.Errorf("move() direction must be a string")
		}
		s.Move(dir)
		return true, nil
	case "plant":
		if len(argVals) != 1 {
			return nil, fmt.Errorf("plant() takes exactly 1 argument")
		}
		crop, ok := argVals[0].(string)
		if !ok {
			return nil, fmt.Errorf("plant() crop must be a string")
		}
		return s.Plant(crop), nil
	case "harvest":
		return s.Harvest(), nil
	case "water":
		s.Water()
		return true, nil
	case "till":
		s.Till()
		return true, nil
	case "swap":
		if len(argVals) != 1 {
			return nil, fmt.Errorf("swap() takes exactly 1 argument")
		}
		dir, ok := argVals[0].(string)
		if !ok {
			return nil, fmt.Errorf("swap() direction must be a string")
		}
		return s.Swap(dir), nil
	case "can_harvest":
		return s.CanHarvest(), nil
	case "get_tile_type":
		return s.GetTileType(), nil
	case "get_crop_state":
		return s.GetCropState(), nil
	case "get_position":
		return s.GetPosition(), nil
	case "measure":
		return s.Measure(), nil
	case "get_farm_size":
		return s.GetFarmSize(), nil
	case "print":
		return nil, nil
	case "len":
		if len(argVals) != 1 {
			return nil, fmt.Errorf("len() takes exactly 1 argument")
		}
		switch v := argVals[0].(type) {
		case string:
			return len(v), nil
		case []any:
			return len(v), nil
		case map[string]any:
			return len(v), nil
		default:
			return 0, nil
		}
	case "range":
		return evalRange(argVals)
	default:
		return nil, fmt.Errorf("unknown function '%s'", c.funcName)
	}
}

// binaryExpr: left op right
type binaryExpr struct {
	left  expr
	op    string
	right expr
}

func (b *binaryExpr) eval(s *MiniSim) (any, error) {
	lv, err := b.left.eval(s)
	if err != nil {
		return nil, err
	}
	rv, err := b.right.eval(s)
	if err != nil {
		return nil, err
	}

	switch b.op {
	case "+":
		return addValues(lv, rv), nil
	case "-":
		return subValues(lv, rv), nil
	case "*":
		return mulValues(lv, rv), nil
	case "/":
		return divValues(lv, rv), nil
	case "%":
		return modValues(lv, rv), nil
	case "**":
		return powValues(lv, rv), nil
	case "==":
		return eqValues(lv, rv), nil
	case "!=":
		return !eqValues(lv, rv), nil
	case "<":
		return ltValues(lv, rv), nil
	case "<=":
		return leValues(lv, rv), nil
	case ">":
		return gtValues(lv, rv), nil
	case ">=":
		return geValues(lv, rv), nil
	default:
		return nil, fmt.Errorf("unknown operator '%s'", b.op)
	}
}

// unaryExpr: op operand
type unaryExpr struct {
	op      string
	operand expr
}

func (u *unaryExpr) eval(s *MiniSim) (any, error) {
	v, err := u.operand.eval(s)
	if err != nil {
		return nil, err
	}
	switch u.op {
	case "-":
		return negValue(v), nil
	case "+":
		return v, nil
	case "not":
		return !isTruthy(v), nil
	default:
		return nil, fmt.Errorf("unknown unary operator '%s'", u.op)
	}
}

// ---- helpers ----

func isTruthy(v any) bool {
	if v == nil {
		return false
	}
	switch x := v.(type) {
	case bool:
		return x
	case int:
		return x != 0
	case float64:
		return x != 0
	case string:
		return x != ""
	case []any:
		return len(x) > 0
	case map[string]any:
		return len(x) > 0
	default:
		return true
	}
}

func eqValues(a, b any) bool {
	if a == nil && b == nil {
		return true
	}
	if a == nil || b == nil {
		return false
	}
	switch av := a.(type) {
	case int:
		bv, ok := b.(int)
		return ok && av == bv
	case float64:
		bv, ok := b.(float64)
		return ok && av == bv
	case string:
		bv, ok := b.(string)
		return ok && av == bv
	case bool:
		bv, ok := b.(bool)
		return ok && av == bv
	case []any:
		bv, ok := b.([]any)
		if !ok || len(av) != len(bv) {
			return false
		}
		for i := range av {
			if !eqValues(av[i], bv[i]) {
				return false
			}
		}
		return true
	case map[string]any:
		bv, ok := b.(map[string]any)
		if !ok || len(av) != len(bv) {
			return false
		}
		for k, av := range av {
			bval, ok := bv[k]
			if !ok || !eqValues(av, bval) {
				return false
			}
		}
		return true
	default:
		return false
	}
}

func ltValues(a, b any) bool {
	switch av := a.(type) {
	case int:
		if bv, ok := b.(int); ok {
			return av < bv
		}
	case float64:
		if bv, ok := b.(float64); ok {
			return av < bv
		}
	case string:
		if bv, ok := b.(string); ok {
			return av < bv
		}
	}
	return false
}

func leValues(a, b any) bool {
	return ltValues(a, b) || eqValues(a, b)
}

func gtValues(a, b any) bool {
	return !leValues(a, b)
}

func geValues(a, b any) bool {
	return !ltValues(a, b)
}

func negValue(v any) any {
	switch av := v.(type) {
	case int:
		return -av
	case float64:
		return -av
	}
	return 0
}

func addValues(a, b any) any {
	switch av := a.(type) {
	case int:
		if bv, ok := b.(int); ok {
			return av + bv
		}
	case float64:
		if bv, ok := b.(float64); ok {
			return av + bv
		}
	case string:
		if bv, ok := b.(string); ok {
			return av + bv
		}
		return av + fmt.Sprintf("%v", b)
	case []any:
		if bv, ok := b.([]any); ok {
			return append(append([]any{}, av...), bv...)
		}
	}
	return fmt.Sprintf("%v%v", a, b)
}

func subValues(a, b any) any {
	switch av := a.(type) {
	case int:
		if bv, ok := b.(int); ok {
			return av - bv
		}
	case float64:
		if bv, ok := b.(float64); ok {
			return av - bv
		}
	}
	return 0
}

func mulValues(a, b any) any {
	switch av := a.(type) {
	case int:
		if bv, ok := b.(int); ok {
			return av * bv
		}
	case float64:
		if bv, ok := b.(float64); ok {
			return av * bv
		}
	}
	return 0
}

func divValues(a, b any) any {
	switch av := a.(type) {
	case int:
		if bv, ok := b.(int); ok {
			if bv == 0 {
				return float64(0)
			}
			return av / bv
		}
	case float64:
		if bv, ok := b.(float64); ok {
			if bv == 0 {
				return float64(0)
			}
			return av / bv
		}
	}
	return 0
}

func modValues(a, b any) any {
	switch av := a.(type) {
	case int:
		if bv, ok := b.(int); ok {
			if bv == 0 {
				return 0
			}
			return av % bv
		}
	case float64:
		if bv, ok := b.(float64); ok {
			if bv == 0 {
				return 0
			}
			return int(av) % int(bv)
		}
	}
	return 0
}

func powValues(a, b any) any {
	switch av := a.(type) {
	case int:
		if bv, ok := b.(int); ok {
			return intPow(av, bv)
		}
	case float64:
		if bv, ok := b.(float64); ok {
			return intPow(int(av), int(bv))
		}
	}
	return 0
}

func intPow(base, exp int) int {
	if exp < 0 {
		return 0
	}
	result := 1
	for i := 0; i < exp; i++ {
		result *= base
	}
	return result
}

func evalRange(args []any) (any, error) {
	if len(args) < 1 || len(args) > 3 {
		return nil, fmt.Errorf("range() takes 1 to 3 arguments")
	}
	var start, end, step int
	switch a0 := args[0].(type) {
	case int:
		start = a0
	case float64:
		start = int(a0)
	default:
		return nil, fmt.Errorf("range() arguments must be integers")
	}
	if len(args) == 1 {
		end = start
		start = 0
		step = 1
	} else {
		switch a1 := args[1].(type) {
		case int:
			end = a1
		case float64:
			end = int(a1)
		default:
			return nil, fmt.Errorf("range() arguments must be integers")
		}
		step = 1
		if len(args) == 3 {
			switch a2 := args[2].(type) {
			case int:
				step = a2
			case float64:
				step = int(a2)
			default:
				return nil, fmt.Errorf("range() arguments must be integers")
			}
		}
	}
	if step == 0 {
		return nil, fmt.Errorf("range() arg 3 must not be zero")
	}
	var result []any
	if step > 0 {
		for i := start; i < end; i += step {
			result = append(result, i)
		}
	} else {
		for i := start; i > end; i += step {
			result = append(result, i)
		}
	}
	return result, nil
}

type directionOffset struct {
	dx, dy int
}

func getDirectionOffset(direction string) directionOffset {
	switch direction {
	case "north":
		return directionOffset{0, -1}
	case "south":
		return directionOffset{0, 1}
	case "east":
		return directionOffset{1, 0}
	case "west":
		return directionOffset{-1, 0}
	}
	return directionOffset{0, 0}
}

// ---- Parser for the drone DSL ----

type parser struct {
	lines []string // raw source lines
	pos   int      // current line index
}

func newParser(source string) *parser {
	rawLines := strings.Split(source, "\n")
	var lines []string
	for _, l := range rawLines {
		// Strip trailing comments
		if idx := strings.Index(l, "#"); idx >= 0 {
			l = l[:idx]
		}
		lines = append(lines, l)
	}
	return &parser{lines: lines}
}

func (p *parser) parse() (stmt, error) {
	return p.parseBlock(0)
}

func (p *parser) parseBlock(baseIndent int) (*blockStmt, error) {
	block := &blockStmt{stmts: []stmt{}}
	for p.pos < len(p.lines) {
		line := p.lines[p.pos]
		// Skip blank lines
		if strings.TrimSpace(line) == "" {
			p.pos++
			continue
		}
		indent := countIndent(line)
		if indent < baseIndent {
			// Dedent: block ended
			break
		}
		if indent > baseIndent && len(block.stmts) > 0 {
			// Unexpected extra indent without a compound statement
			return nil, fmt.Errorf("unexpected indent at line %d", p.pos+1)
		}
		// Check for compound statements
		trimmed := strings.TrimSpace(line)

		if strings.HasPrefix(trimmed, "for ") {
			stmt, consumed, err := p.parseFor(indent)
			if err != nil {
				return nil, err
			}
			block.stmts = append(block.stmts, stmt)
			p.pos += consumed
			continue
		}
		if strings.HasPrefix(trimmed, "while ") {
			stmt, consumed, err := p.parseWhile(indent)
			if err != nil {
				return nil, err
			}
			block.stmts = append(block.stmts, stmt)
			p.pos += consumed
			continue
		}
		if strings.HasPrefix(trimmed, "if ") {
			stmt, consumed, err := p.parseIf(indent)
			if err != nil {
				return nil, err
			}
			block.stmts = append(block.stmts, stmt)
			p.pos += consumed
			continue
		}
		if strings.HasPrefix(trimmed, "pass") {
			block.stmts = append(block.stmts, &passStmt{})
			p.pos++
			continue
		}

		// Simple statement
		s, err := p.parseSimpleStatement(line)
		if err != nil {
			return nil, err
		}
		block.stmts = append(block.stmts, s)
		p.pos++
	}
	return block, nil
}

func (p *parser) parseSimpleStatement(line string) (stmt, error) {
	trimmed := strings.TrimSpace(line)

	// Assignment: name = expr
	if idx := strings.Index(trimmed, " = "); idx > 0 {
		name := strings.TrimSpace(trimmed[:idx])
		exprStr := strings.TrimSpace(trimmed[idx+3:])
		e, err := parseExpression(exprStr)
		if err != nil {
			return nil, err
		}
		return &assignStmt{name: name, expr: e}, nil
	}

	// Function call statement
	if isFunctionCall(trimmed) {
		e, err := parseExpression(trimmed)
		if err != nil {
			return nil, err
		}
		return &exprStmt{expr: e}, nil
	}

	return nil, fmt.Errorf("unrecognized statement: %s", trimmed)
}

func (p *parser) parseFor(baseIndent int) (stmt, int, error) {
	// p.pos is at the "for" line
	line := p.lines[p.pos]
	if !strings.HasPrefix(line, "for ") || !strings.HasSuffix(line, ":") {
		return nil, 0, fmt.Errorf("invalid for statement: %s", line)
	}
	inner := strings.TrimSuffix(strings.TrimPrefix(line, "for "), ":")
	inner = strings.TrimSpace(inner)

	inIdx := strings.Index(inner, " in ")
	if inIdx < 0 {
		return nil, 0, fmt.Errorf("expected 'in' in for statement: %s", line)
	}
	varName := strings.TrimSpace(inner[:inIdx])
	rest := strings.TrimSpace(inner[inIdx+4:])

	if !strings.HasPrefix(rest, "range(") || !strings.HasSuffix(rest, ")") {
		return nil, 0, fmt.Errorf("expected range(...) in for statement: %s", line)
	}
	rangeArgsStr := rest[len("range(") : len(rest)-1]
	rangeExpr, err := parseExpression("range(" + rangeArgsStr + ")")
	if err != nil {
		return nil, 0, err
	}

	// Advance past the for line, then parse the body
	p.pos++
	bodyIndent := baseIndent + 4
	body, err := p.parseBlock(bodyIndent)
	if err != nil {
		return nil, 0, err
	}
	// p.pos is already advanced past the body by parseBlock
	return &forStmt{name: varName, rangeExpr: rangeExpr, body: body}, 0, nil
}

func (p *parser) parseWhile(baseIndent int) (stmt, int, error) {
	line := p.lines[p.pos]
	if !strings.HasPrefix(line, "while ") || !strings.HasSuffix(line, ":") {
		return nil, 0, fmt.Errorf("invalid while statement: %s", line)
	}
	condStr := strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(line, "while "), ":"))
	cond, err := parseExpression(condStr)
	if err != nil {
		return nil, 0, err
	}

	p.pos++
	bodyIndent := baseIndent + 4
	body, err := p.parseBlock(bodyIndent)
	if err != nil {
		return nil, 0, err
	}
	return &whileStmt{cond: cond, body: body}, 0, nil
}

func (p *parser) parseIf(baseIndent int) (stmt, int, error) {
	var conditions []expr
	var bodies []*blockStmt
	var elseBody *blockStmt

	for {
		line := strings.TrimSpace(p.lines[p.pos])
		if strings.HasPrefix(line, "if ") || strings.HasPrefix(line, "elif ") {
			keyword := "if "
			if strings.HasPrefix(line, "elif ") {
				keyword = "elif "
			}
			condStr := strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(line, keyword), ":"))
			cond, err := parseExpression(condStr)
			if err != nil {
				return nil, 0, err
			}
			p.pos++
			bodyIndent := baseIndent + 4
			body, err := p.parseBlock(bodyIndent)
			if err != nil {
				return nil, 0, err
			}
			conditions = append(conditions, cond)
			bodies = append(bodies, body)
			continue
		}
		if strings.HasPrefix(line, "else ") {
			rest := strings.TrimSpace(strings.TrimPrefix(line, "else "))
			rest = strings.TrimSuffix(rest, ":")
			rest = strings.TrimSpace(rest)
			if rest != "" {
				return nil, 0, fmt.Errorf("invalid else statement: %s", line)
			}
			p.pos++
			bodyIndent := baseIndent + 4
			body, err := p.parseBlock(bodyIndent)
			if err != nil {
				return nil, 0, err
			}
			elseBody = body
			continue
		}
		break
	}

	return &ifStmt{conditions: conditions, bodies: bodies, elseBody: elseBody}, 0, nil
}

func countIndent(line string) int {
	count := 0
	for _, ch := range line {
		if ch == ' ' {
			count++
		} else if ch == '\t' {
			count += 4
		} else {
			break
		}
	}
	return count
}

// ---- Expression parser (Pratt-style, simple) ----

func parseExpression(s string) (expr, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, fmt.Errorf("empty expression")
	}
	return parseLogicalOr(s)
}

func parseLogicalOr(s string) (expr, error) {
	left, rest, err := splitBinary(s, "or")
	if err != nil {
		return nil, err
	}
	if rest != "" {
		right, err := parseLogicalAnd(rest)
		if err != nil {
			return nil, err
		}
		return &binaryExpr{left: left, op: "or", right: right}, nil
	}
	return parseLogicalAnd(s)
}

func parseLogicalAnd(s string) (expr, error) {
	left, rest, err := splitBinary(s, "and")
	if err != nil {
		return nil, err
	}
	if rest != "" {
		right, err := parseEquality(rest)
		if err != nil {
			return nil, err
		}
		return &binaryExpr{left: left, op: "and", right: right}, nil
	}
	return parseEquality(s)
}

func parseEquality(s string) (expr, error) {
	left, rest, op, err := splitBinaryOp(s, []string{"==", "!="})
	if err != nil {
		return nil, err
	}
	if op == "" {
		return parseComparison(s)
	}
	right, err := parseComparison(rest)
	if err != nil {
		return nil, err
	}
	return &binaryExpr{left: left, op: op, right: right}, nil
}

func parseComparison(s string) (expr, error) {
	left, rest, op, err := splitBinaryOp(s, []string{"<=", ">=", "<", ">"})
	if err != nil {
		return nil, err
	}
	if op == "" {
		return parseAddition(s)
	}
	right, err := parseAddition(rest)
	if err != nil {
		return nil, err
	}
	return &binaryExpr{left: left, op: op, right: right}, nil
}

func parseAddition(s string) (expr, error) {
	left, rest, op, err := splitBinaryOp(s, []string{"+", "-"})
	if err != nil {
		return nil, err
	}
	if op == "" {
		return parseMultiplication(s)
	}
	right, err := parseMultiplication(rest)
	if err != nil {
		return nil, err
	}
	return &binaryExpr{left: left, op: op, right: right}, nil
}

func parseMultiplication(s string) (expr, error) {
	left, rest, op, err := splitBinaryOp(s, []string{"*", "/", "%", "**"})
	if err != nil {
		return nil, err
	}
	if op == "" {
		return parseUnary(s)
	}
	right, err := parseUnary(rest)
	if err != nil {
		return nil, err
	}
	return &binaryExpr{left: left, op: op, right: right}, nil
}

func parseUnary(s string) (expr, error) {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, "not ") {
		operand, err := parseUnary(strings.TrimSpace(s[4:]))
		if err != nil {
			return nil, err
		}
		return &unaryExpr{op: "not", operand: operand}, nil
	}
	if strings.HasPrefix(s, "-") {
		rest := strings.TrimSpace(s[1:])
		if rest != "" && (isDigitOrDot(rest[0])) {
			num, err := parseNumber("-" + rest)
			if err != nil {
				return nil, err
			}
			return num, nil
		}
		operand, err := parseUnary(rest)
		if err != nil {
			return nil, err
		}
		return &unaryExpr{op: "-", operand: operand}, nil
	}
	if strings.HasPrefix(s, "+") {
		rest := strings.TrimSpace(s[1:])
		return parseUnary(rest)
	}
	return parsePrimary(s)
}

func parsePrimary(s string) (expr, error) {
	s = strings.TrimSpace(s)

	// String literal
	if len(s) >= 2 && (s[0] == '"' || s[0] == '\'') && s[len(s)-1] == s[0] {
		return &literalExpr{value: s[1 : len(s)-1]}, nil
	}

	// Boolean / None
	if s == "True" {
		return &literalExpr{value: true}, nil
	}
	if s == "False" {
		return &literalExpr{value: false}, nil
	}
	if s == "None" {
		return &literalExpr{value: nil}, nil
	}

	// Number
	if isDigitOrDot(s[0]) {
		return parseNumber(s)
	}

	// Function call: name(args)
	if isFunctionCall(s) {
		return parseCall(s)
	}

	// Identifier
	if isIdentifierStart(s[0]) {
		return &identifierExpr{name: s}, nil
	}

	return nil, fmt.Errorf("cannot parse expression: %s", s)
}

func parseCall(s string) (expr, error) {
	parenIdx := strings.Index(s, "(")
	if parenIdx < 0 || !strings.HasSuffix(s, ")") {
		return nil, fmt.Errorf("invalid function call: %s", s)
	}
	name := strings.TrimSpace(s[:parenIdx])
	argsStr := s[parenIdx+1 : len(s)-1]
	argsStr = strings.TrimSpace(argsStr)

	var args []expr
	if argsStr != "" {
		parts := splitTopLevel(argsStr, ',')
		for _, part := range parts {
			part = strings.TrimSpace(part)
			if part == "" {
				continue
			}
			e, err := parseExpression(part)
			if err != nil {
				return nil, err
			}
			args = append(args, e)
		}
	}
	return &callExpr{funcName: name, args: args}, nil
}

func parseNumber(s string) (expr, error) {
	s = strings.TrimSpace(s)
	if strings.Contains(s, ".") {
		f, err := strconv.ParseFloat(s, 64)
		if err != nil {
			return nil, fmt.Errorf("invalid number: %s", s)
		}
		return &literalExpr{value: f}, nil
	}
	n, err := strconv.Atoi(s)
	if err != nil {
		return nil, fmt.Errorf("invalid integer: %s", s)
	}
	return &literalExpr{value: n}, nil
}

func isDigitOrDot(ch byte) bool {
	return ch >= '0' && ch <= '9' || ch == '.'
}

func isIdentifierStart(ch byte) bool {
	return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == '_'
}

func isFunctionCall(s string) bool {
	parenIdx := strings.Index(s, "(")
	return parenIdx >= 0 && strings.HasSuffix(s, ")") && parenIdx < len(s)-1
}

// splitBinary splits s at the top-level occurrence of op, returning left, rest.
// rest is the part after the operator (without the operator itself).
func splitBinary(s, op string) (expr, string, error) {
	left, rest, foundOp, err := splitBinaryOp(s, []string{op})
	if err != nil {
		return nil, "", err
	}
	if foundOp == "" {
		primary, err := parsePrimary(s)
		if err != nil {
			return nil, "", err
		}
		return primary, "", nil
	}
	return left, rest, nil
}

// splitBinaryOp finds the first top-level occurrence of any of the given operators.
// Returns leftExpr, restAfterOp, operator, error.
// leftExpr is a parsed expression for the left side.
func splitBinaryOp(s string, ops []string) (expr, string, string, error) {
	depth := 0
	bestIdx := -1
	bestOp := ""
	for i := 0; i < len(s); i++ {
		ch := s[i]
		switch ch {
		case '(', '[', '{':
			depth++
		case ')', ']', '}':
			if depth > 0 {
				depth--
			}
		}
		if depth > 0 {
			continue
		}
		for _, op := range ops {
			if strings.HasPrefix(s[i:], op) {
				if bestIdx < 0 || i < bestIdx || (i == bestIdx && len(op) > len(bestOp)) {
					bestIdx = i
					bestOp = op
				}
			}
		}
	}
	if bestIdx < 0 {
		primary, err := parsePrimary(s)
		return primary, "", "", err
	}
	leftStr := strings.TrimSpace(s[:bestIdx])
	rightStr := strings.TrimSpace(s[bestIdx+len(bestOp):])
	left, err := parsePrimary(leftStr)
	if err != nil {
		return nil, "", "", err
	}
	return left, rightStr, bestOp, nil
}

// splitTopLevel splits s by sep at depth 0 (ignoring separators inside brackets/parens/quotes).
func splitTopLevel(s string, sep rune) []string {
	var parts []string
	depth := 0
	inQuote := false
	quoteChar := byte(0)
	current := strings.Builder{}
	for i := 0; i < len(s); i++ {
		ch := s[i]
		if inQuote {
			current.WriteByte(ch)
			if ch == quoteChar {
				inQuote = false
			}
			continue
		}
		if ch == '"' || ch == '\'' {
			inQuote = true
			quoteChar = ch
			current.WriteByte(ch)
			continue
		}
		switch ch {
		case '(', '[', '{':
			depth++
			current.WriteByte(ch)
		case ')', ']', '}':
			if depth > 0 {
				depth--
			}
			current.WriteByte(ch)
		default:
			if rune(ch) == sep && depth == 0 {
				parts = append(parts, current.String())
				current.Reset()
			} else {
				current.WriteByte(ch)
			}
		}
	}
	parts = append(parts, current.String())
	return parts
}

// VerifyReplay validates code execution by running a deterministic mini-interpreter.
func VerifyReplay(req ReplayVerificationRequest) ReplayVerificationResult {
	if req.ClaimedTicks <= 0 {
		return ReplayVerificationResult{Valid: false, Reason: "Invalid claimed ticks"}
	}
	if req.InitialGridSize <= 0 {
		req.InitialGridSize = 3
	}

	sim := NewMiniSim(req.InitialGridSize)

	p := newParser(req.Code)
	program, err := p.parse()
	if err != nil {
		return ReplayVerificationResult{
			Valid:          false,
			SimulatedTicks: sim.ticks,
			Reason:         fmt.Sprintf("Code parse error: %s", err.Error()),
		}
	}

	if err := program.execute(sim); err != nil {
		return ReplayVerificationResult{
			Valid:          false,
			SimulatedTicks: sim.ticks,
			Reason:         fmt.Sprintf("Execution error: %s", err.Error()),
		}
	}

	// Verify minimum physical tick limits
	if req.ClaimedTicks < sim.ticks/2 {
		return ReplayVerificationResult{
			Valid:          false,
			SimulatedTicks: sim.ticks,
			Reason:         "Claimed ticks is significantly lower than physical simulation cost.",
		}
	}

	// Verify claimed ticks is not absurdly higher than simulated (anti-inflation)
	if req.ClaimedTicks > sim.ticks*2+1000 {
		return ReplayVerificationResult{
			Valid:          false,
			SimulatedTicks: sim.ticks,
			Reason:         "Claimed ticks is significantly higher than physical simulation cost.",
		}
	}

	return ReplayVerificationResult{
		Valid:          true,
		SimulatedTicks: sim.ticks,
		Reason:         "Replay verified successfully.",
	}
}