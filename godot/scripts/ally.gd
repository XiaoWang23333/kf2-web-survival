class_name KFAlly
extends Node3D
## 一名 AI 队友：Quaternius CC0 模块化角色 + 编队跟随、自动索敌、去同步的低 DPS 压制火力、
## 倒地/救起与头顶细血条。刻意保持低伤害，主角仍然是玩家自己。

const DEFS := [
	{"key": "commando", "name": "REYES", "perk": "COMMANDO", "model": "Soldier_Male",
		"hp": 120.0, "dmg": 9.0, "rate": 2.6, "range": 21.0, "acc": 0.60,
		"react": 0.26, "tempo": 1.06, "stride": 3.7, "slot": Vector3(-3.0, 0.0, -3.4),
		"col": Color(0.50, 0.88, 0.63)},
	{"key": "support", "name": "FOSTER", "perk": "SUPPORT", "model": "BlueSoldier_Male",
		"hp": 150.0, "dmg": 17.0, "rate": 0.85, "range": 15.0, "acc": 0.55,
		"react": 0.48, "tempo": 0.88, "stride": 2.9, "slot": Vector3(3.0, 0.0, -3.4),
		"col": Color(0.56, 0.81, 1.0)},
	{"key": "medic", "name": "TANAKA", "perk": "FIELD MEDIC", "model": "Soldier_Female",
		"hp": 110.0, "dmg": 7.0, "rate": 3.0, "range": 18.0, "acc": 0.58,
		"react": 0.36, "tempo": 1.18, "stride": 3.2, "slot": Vector3(0.0, 0.0, -5.4),
		"col": Color(1.0, 0.89, 0.63), "medic": true},
]

static func defs() -> Array:
	return DEFS

const FACE_YAW := PI   # Quaternius 模型正面朝 +Z，让 -Z 成为朝向方向

var def: Dictionary
var main: Node3D
var player: Node3D
var hp := 120.0
var down := false
var down_t := 0.0
var revive_t := 0.0
var fire_cd := 0.0
var react_t := 0.0
var target: Object = null
var sway := 0.0
var phase := 0.0
var cur_clip := ""
var anim: AnimationPlayer
var root_vis: Node3D
var char_model: Node3D
var hp_bar: MeshInstance3D
var hp_bg: MeshInstance3D
var tracers: Array = []
var kills := 0
var shots := 0

func setup(p_def: Dictionary, p_main: Node3D, p_player: Node3D) -> void:
	def = p_def
	main = p_main
	player = p_player
	hp = float(def["hp"])
	phase = randf() * 6.28
	sway = randf_range(-0.4, 0.4)
	fire_cd = randf_range(0.2, 0.9)
	_build_model()

func _build_model() -> void:
	root_vis = Node3D.new()
	root_vis.rotation.y = FACE_YAW
	add_child(root_vis)
	var ps: PackedScene = load("res://assets/characters/%s.glb" % str(def["model"]))
	if ps != null:
		char_model = ps.instantiate() as Node3D
		root_vis.add_child(char_model)
		# 和 Zed 同一套 Poly Haven 1k PBR，让小队与场景材质语言一致
		var tex_ids: Array[String] = ["denim_fabric", "brown_leather"]
		var mat_i := 0
		for mi in char_model.find_children("*", "MeshInstance3D", true, false):
			var mm := mi as MeshInstance3D
			mm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			if mm.mesh == null:
				continue
			for si in range(mm.mesh.get_surface_count()):
				var src := mm.mesh.surface_get_material(si) as StandardMaterial3D
				if src == null:
					continue
				var mat := src.duplicate() as StandardMaterial3D
				mat.albedo_color = src.albedo_color.lerp(Color(1, 1, 1), 0.35)
				var base: String = "res://assets/textures/" + tex_ids[mat_i % tex_ids.size()] + "_"
				mat_i += 1
				var dt: Texture2D = load(base + "diff.jpg")
				if dt != null:
					mat.albedo_texture = dt
					mat.uv1_scale = Vector3(2.0, 2.0, 1.0)
				var nt: Texture2D = load(base + "nor_gl.jpg")
				if nt != null:
					mat.normal_enabled = true
					mat.normal_texture = nt
					mat.normal_scale = 0.35
				mat.rim_enabled = true
				mat.rim = 0.42
				mat.rim_tint = 0.7
				mm.set_surface_override_material(si, mat)
		for ap in char_model.find_children("*", "AnimationPlayer", true, false):
			anim = ap as AnimationPlayer
			break
	# 队友配色补光：夜景里能一眼和 Zed 区分
	var rim := OmniLight3D.new()
	rim.light_color = def["col"]
	rim.light_energy = 1.15
	rim.omni_range = 3.4
	rim.position = Vector3(0, 1.35, 0)
	add_child(rim)
	# 头顶细血条（两个不反光的平面，随血量缩放）
	hp_bg = MeshInstance3D.new()
	var bgq := QuadMesh.new()
	bgq.size = Vector2(0.92, 0.075)
	hp_bg.mesh = bgq
	var bgm := StandardMaterial3D.new()
	bgm.albedo_color = Color(0.04, 0.05, 0.07)
	bgm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bgm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	hp_bg.material_override = bgm
	hp_bg.position = Vector3(0, 2.16, 0)
	add_child(hp_bg)
	hp_bar = MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(0.88, 0.045)
	hp_bar.mesh = q
	var m := StandardMaterial3D.new()
	m.albedo_color = def["col"]
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	hp_bar.material_override = m
	hp_bar.position = Vector3(0, 2.16, 0.01)
	add_child(hp_bar)
	_update_bar()
	_play_clip("Idle")

func _play_clip(clip: String) -> void:
	if anim == null or clip == cur_clip or not anim.has_animation(clip):
		return
	cur_clip = clip
	var a := anim.get_animation(clip)
	a.loop_mode = Animation.LOOP_LINEAR
	anim.play(clip)
	anim.speed_scale = float(def["tempo"])

func _find_target() -> Object:
	var best := float(def["range"]) + 6.0
	var found: Object = null
	for z in main.zeds:
		if not is_instance_valid(z) or z.dead:
			continue
		var d := global_position.distance_to(z.global_position)
		if d < best:
			best = d
			found = z
	return found

func hurt(amount: float, from: Vector3) -> void:
	if down:
		return
	hp -= amount
	if hp <= 0.0:
		hp = 0.0
		down = true
		down_t = 0.0
		revive_t = 0.0
		_play_clip("Death")
		main.feed("%s 倒地 · 靠近救起" % str(def["name"]))
	else:
		main.fx_blood(global_position + Vector3(0, 1.1, 0), false)

func revive() -> void:
	down = false
	hp = float(def["hp"]) * 0.55
	down_t = 0.0
	revive_t = 0.0
	_play_clip("Idle")
	main.feed("%s 已归队" % str(def["name"]))

func _add_tracer(to: Vector3) -> void:
	var from := global_position + Vector3(0, 1.28, 0) - global_transform.basis.z * 0.5
	var d := to - from
	if d.length() < 0.05:
		return
	# 美术向：原来整条 20m 的硬边黄线会横穿玩家视野；只画近端一小段短曳光
	if d.length() > 8.0:
		to = from + d.normalized() * 8.0
		d = to - from
	var mi := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(0.012, 0.012, d.length())
	mi.mesh = box
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.95, 0.86, 0.68)
	m.emission_enabled = true
	m.emission = Color(0.90, 0.72, 0.46)
	m.emission_energy_multiplier = 1.4
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	mi.position = (from + to) * 0.5
	# 必须先入场景树再 look_at，否则 Godot 报 "Node not inside tree" 且朝向不生效
	main.add_child(mi)
	mi.look_at(to, Vector3.UP)
	tracers.append({"mesh": mi, "t": 0.055})

func _update_tracers(delta: float) -> void:
	for i in range(tracers.size() - 1, -1, -1):
		var t: Dictionary = tracers[i]
		t["t"] = float(t["t"]) - delta
		if float(t["t"]) <= 0.0:
			if is_instance_valid(t["mesh"]):
				t["mesh"].queue_free()
			tracers.remove_at(i)

func _fire(z: Object) -> void:
	shots += 1
	fire_cd = (1.0 / float(def["rate"])) * randf_range(0.85, 1.25)
	_play_clip("Shoot_OneHanded")
	var point: Vector3 = z.global_position + Vector3(0, 1.15, 0)
	_add_tracer(point)
	main.play_sfx("shot")
	if randf() <= float(def["acc"]):
		var before: bool = z.dead
		z.hit(float(def["dmg"]) * main.zt_damage_mul(), false, point)
		if not before and z.dead:
			kills += 1

func _physics_process(delta: float) -> void:
	_update_tracers(delta)
	if player == null or main == null or not main.running:
		return
	phase += delta
	var to_player := player.global_position - global_position
	if down:
		down_t += delta
		# 玩家靠近 2.5m 内 1.6 秒自动救起
		if to_player.length() < 2.5 and not main.game_over_flag:
			revive_t += delta
			if revive_t > 1.6:
				revive()
		else:
			revive_t = 0.0
		root_vis.rotation.x = lerpf(root_vis.rotation.x, -1.35, clampf(delta * 4.0, 0.0, 1.0))
		_update_bar()
		return
	root_vis.rotation.x = lerpf(root_vis.rotation.x, 0.0, clampf(delta * 4.0, 0.0, 1.0))
	# 编队跟随：以玩家朝向为基准的槽位，加一点各人不同的摆动，避免三人动作同步
	var slot: Vector3 = def["slot"]
	var yaw_p: float = player.yaw
	var fwd := Vector3(-sin(yaw_p), 0, -cos(yaw_p))
	var right := Vector3(cos(yaw_p), 0, -sin(yaw_p))
	var wob := sin(phase * 0.7 + sway) * 0.55
	var want: Vector3 = player.global_position + right * (slot.x + wob) + fwd * slot.z
	want.y = 0.0
	var d := want - global_position
	d.y = 0.0
	var dist := d.length()
	if dist > 0.6:
		var sp: float = minf(float(def["stride"]) + dist * 0.35, 8.0)
		global_position += d.normalized() * minf(sp * delta, dist)
		_play_clip("Run" if dist > 4.0 else "Walk")
	else:
		_play_clip("Idle")
	# 队友只允许待在侧后方：玩家急退/急转时编队跟随会被甩到准星前，
	# 1.75m 高的模型贴脸会把整个画面糊住，比少一个队友糟得多
	var rel := global_position - player.global_position
	rel.y = 0.0
	var ahead := rel.dot(fwd)
	if ahead > -0.8 or rel.length() < 2.1:
		var side_sign := 1.0 if float(slot.x) >= 0.0 else -1.0
		var safe := player.global_position - fwd * maxf(2.6, absf(float(slot.z)) * 0.7) \
			+ right * (1.8 * side_sign)
		safe.y = 0.0
		var k := clampf(delta * 7.0, 0.0, 1.0)
		global_position.x = lerpf(global_position.x, safe.x, k)
		global_position.z = lerpf(global_position.z, safe.z, k)
	# 索敌与转向：每人的反应延迟与节奏不同
	react_t -= delta
	if react_t <= 0.0:
		react_t = float(def["react"]) + randf() * 0.18
		target = _find_target()
	if is_instance_valid(target) and not target.dead:
		var look: Vector3 = target.global_position - global_position
		look.y = 0.0
		if look.length() > 0.05:
			var want_yaw := atan2(-look.x, -look.z)
			rotation.y = lerpf(rotation.y, want_yaw, clampf(delta * float(def["tempo"]) * 4.0, 0.0, 1.0))
	fire_cd -= delta
	if fire_cd <= 0.0 and is_instance_valid(target) and not target.dead:
		if global_position.distance_to(target.global_position) <= float(def["range"]):
			_fire(target)
		else:
			fire_cd = 0.25
	# 队医：缓慢自愈并给附近队友回血
	if bool(def.get("medic", false)):
		hp = minf(float(def["hp"]), hp + delta * 1.6)
		for a in main.allies:
			if is_instance_valid(a) and a != self and not a.down \
					and global_position.distance_to(a.global_position) < 7.0:
				a.hp = minf(float(a.def["hp"]), a.hp + delta * 2.2)
	_update_bar()

func _update_bar() -> void:
	if hp_bar == null:
		return
	var k: float = clampf(hp / float(def["hp"]), 0.0, 1.0)
	# 血条缩放以左端为锚点，不能让中心缩放把条子推到名字外面
	hp_bar.scale.x = maxf(k, 0.001)
	hp_bar.position = Vector3(-(1.0 - k) * 0.44, 2.16, 0.01)
	# 两个 billboard quad 的固定 +Z 偏移在队友转身 180° 后会翻到背面，
	# 导致只看到黑底；每帧按相机方向把彩条推到黑底前面，任意视角都可读。
	var cam := get_viewport().get_camera_3d()
	if cam != null:
		var off: Vector3 = (cam.global_position - hp_bg.global_position).normalized() * 0.02
		hp_bar.global_position = to_global(hp_bar.position) + off
	# 血条常驻（用户明确要求保留队友血条、去掉名牌），受伤才变色/变短
	hp_bar.visible = true
	hp_bg.visible = true
	(hp_bar.material_override as StandardMaterial3D).albedo_color = \
		Color(0.92, 0.24, 0.18) if down else def["col"]
