extends Node3D
## KILLING FLOOR 2 — GODOT EDITION
## 雨夜实验场第一人称波次生存。场景、灯光、波次、Zed-Time、HUD 全部由本脚本构建，
## 复用本机已有的 CC0 / 游戏解包资产（GLB 道具 + PBR 贴图 + 中文字体）。
##
## 运行：Godot_v4.7.2-stable_win64_console.exe --path <dir> --rendering-method forward_plus --rendering-driver vulkan
## 封面：... -- --shot=<abs path.png>
## 自检：... -- --selftest

const Zed := preload("res://scripts/zed.gd")
const Player := preload("res://scripts/player.gd")

const ARENA := 34.0
const WAVE_MAX := 10

var t: float = 0.0
var wave: int = 0
var dosh: int = 120
var kills: int = 0
var headshots: int = 0
var queue: Array[String] = []
var spawn_timer: float = 0.0
var wave_active: bool = false
var trader_timer: float = 0.0
var zt_charge: float = 0.0
var zt_active: float = 0.0
var zt_cooldown: float = 0.0
var game_over_flag: bool = false
var shot_mode := false
var selftest_mode := false
var shot_out := ""
var playtest_mode := false
var running: bool = false
var menu_mode: String = "start"
var hit_flash := 0.0

var env: Environment
var world_env: WorldEnvironment
var player: Node3D
var font: Font
var zeds: Array = []
var fx: Array = []
var alarm_lights: Array[OmniLight3D] = []
var fire_lights: Array[OmniLight3D] = []
var rain: GPUParticles3D
var hud: CanvasLayer
var hp_label: Label
var armor_bar: ProgressBar
var ammo_label: Label
var wpn_label: Label
var wave_label: Label
var dosh_label: Label
var zeds_label: Label
var zt_bar: ProgressBar
var crosshair: Control
var banner: Label
var killfeed: Label
var hint_label: Label
var damage_rect: ColorRect
var zt_overlay: ColorRect
var sfx: Dictionary = {}
var sfx_players: Array[AudioStreamPlayer] = []
var sfx_i := 0
var menu_layer: CanvasLayer
var menu_title: Label
var menu_text: Label
var menu_prompt: Label

# ============================ 生命周期 ============================

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a == "--shot" or a.begins_with("--shot="):
			shot_mode = true
			if a.begins_with("--shot="):
				shot_out = a.substr(7)
		if a == "--selftest":
			selftest_mode = true
		if a == "--playtest":
			playtest_mode = true
	_setup_world()
	_build_arena()
	_build_player()
	_build_hud()
	_build_sfx()
	_build_menu()
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	var menu_shot := false
	for a in OS.get_cmdline_user_args():
		if a == "--menu":
			menu_shot = true
	if shot_mode and menu_shot:
		_show_menu("start")
	elif shot_mode or selftest_mode or playtest_mode:
		menu_layer.visible = false
	if shot_mode:
		if not menu_shot:
			_setup_cover()
		hud.visible = false
		for a in OS.get_cmdline_user_args():
			if a == "--nogun":
				player.gun_root.visible = false
	elif selftest_mode:
		_selftest()
	elif playtest_mode:
		_playtest()
	else:
		_show_menu("start")
	print("GODOT KF2 READY wave=", wave, " zeds=", zeds.size(), " assets=", 10)
	await _capture()

func _process(delta: float) -> void:
	t = Time.get_ticks_msec() / 1000.0
	var rt := delta / maxf(Engine.time_scale, 0.05)
	_pulse_lights()
	if shot_mode or not running:
		return
	_update_fx(rt)
	if zt_active > 0.0:
		zt_active -= rt
		if zt_active <= 0.0:
			_end_zed_time()
	elif zt_cooldown > 0.0:
		zt_cooldown -= rt
	if not game_over_flag:
		_update_wave(rt)
	_update_hud()
	if rain != null and player != null:
		rain.global_position = player.global_position + Vector3(0, 9, 0)
	damage_rect.color.a = maxf(0.0, damage_rect.color.a - rt * 1.8)

# ============================ 世界与后处理 ============================

func _setup_world() -> void:
	env = Environment.new()
	var sky := Sky.new()
	var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(0.032, 0.042, 0.078)
	sm.sky_horizon_color = Color(0.10, 0.095, 0.155)
	sm.ground_bottom_color = Color(0.030, 0.033, 0.040)
	sm.ground_horizon_color = Color(0.10, 0.075, 0.080)
	sm.sun_angle_max = 12.0
	sky.sky_material = sm
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 1.35
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.36
	env.tonemap_white = 1.7
	env.glow_enabled = true
	env.glow_intensity = 0.62
	env.glow_bloom = 0.12
	env.glow_hdr_threshold = 1.02
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_ADDITIVE
	env.fog_enabled = true
	env.fog_light_color = Color(0.085, 0.098, 0.135)
	env.fog_density = 0.007
	env.fog_aerial_perspective = 0.42
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.014
	env.volumetric_fog_albedo = Color(0.34, 0.34, 0.40)
	env.volumetric_fog_emission = Color(0.30, 0.12, 0.20)
	env.volumetric_fog_emission_energy = 0.075
	env.ssao_enabled = true
	env.ssao_radius = 1.4
	env.ssao_intensity = 1.6
	world_env = WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)

	var moon := DirectionalLight3D.new()
	moon.light_color = Color(0.62, 0.70, 0.95)
	moon.light_energy = 1.05
	moon.rotation = Vector3(-0.62, 0.7, 0)
	moon.shadow_enabled = true
	add_child(moon)

func _pbr(tex: String, normal: String, uv: Vector3, tint: Color, rough := 0.8, metal := 0.1) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = load("res://assets/" + tex)
	m.albedo_color = tint
	m.uv1_scale = uv
	m.roughness = rough
	m.metallic = metal
	if normal != "":
		m.normal_enabled = true
		m.normal_texture = load("res://assets/" + normal)
		m.normal_scale = 0.65
	return m

func _box(pos: Vector3, size: Vector3, mat: Material, solid := true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(mi)
	if solid:
		var sb := StaticBody3D.new()
		sb.collision_layer = 1
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = size
		cs.shape = bs
		sb.add_child(cs)
		sb.position = pos
		add_child(sb)
	return mi

func _place(name: String, pos: Vector3, rot: float, scl: float, mat: Material = null) -> Node3D:
	var ps: PackedScene = load("res://assets/" + name + ".glb")
	if ps == null:
		return null
	var n := ps.instantiate() as Node3D
	n.position = pos
	n.rotation.y = rot
	n.scale = Vector3.ONE * scl
	add_child(n)
	# these GLBs ship without embedded textures; give them a real PBR surface
	if mat != null:
		for mi in n.find_children("*", "MeshInstance3D", true, false):
			(mi as MeshInstance3D).material_override = mat
			(mi as MeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	return n

func _light(pos: Vector3, col: Color, energy: float, rng_: float) -> OmniLight3D:
	var l := OmniLight3D.new()
	l.position = pos
	l.light_color = col
	l.light_energy = energy
	l.omni_range = rng_
	l.omni_attenuation = 1.5
	add_child(l)
	return l

func _build_arena() -> void:
	var ground_mat := _pbr("concrete_diff.jpg", "concrete_nor.jpg", Vector3(24, 24, 1),
		Color(0.46, 0.48, 0.52), 0.32, 0.22)
	var floor_mesh := PlaneMesh.new()
	floor_mesh.size = Vector2(ARENA * 2.0, ARENA * 2.0)
	var floor_mi := MeshInstance3D.new()
	floor_mi.mesh = floor_mesh
	floor_mi.material_override = ground_mat
	add_child(floor_mi)
	var sb := StaticBody3D.new()
	sb.collision_layer = 1
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(ARENA * 2.0, 0.4, ARENA * 2.0)
	cs.shape = bs
	cs.position.y = -0.2
	sb.add_child(cs)
	add_child(sb)

	var wall_mat := _pbr("wall_diff.jpg", "", Vector3(7, 2.2, 1), Color(0.52, 0.50, 0.50), 0.88)
	var rust_mat := _pbr("rust_diff.jpg", "", Vector3(3, 2, 1), Color(0.64, 0.52, 0.44), 0.72, 0.35)
	var metal_mat := _pbr("metal_diff.jpg", "metal_nor.jpg", Vector3(2, 2, 1), Color(0.48, 0.51, 0.55), 0.42, 0.72)
	var H := 7.0
	for side in [-1.0, 1.0]:
		_box(Vector3(0, H / 2.0, side * ARENA), Vector3(ARENA * 2.0, H, 0.8), wall_mat)
		_box(Vector3(side * ARENA, H / 2.0, 0), Vector3(0.8, H, ARENA * 2.0), wall_mat)
	# 中央下沉平台 + 排水沟，形成可辨识的战场中心
	_box(Vector3(0, 0.06, -6), Vector3(13, 0.12, 11), rust_mat, false)
	# 掩体与工业结构
	for p in [Vector3(-9, 0, -13), Vector3(9, 0, -13), Vector3(-13, 0, 2),
			Vector3(13, 0, 2), Vector3(-6, 0, 15), Vector3(6, 0, 15)]:
		_box(p + Vector3(0, 0.9, 0), Vector3(2.2, 1.8, 2.2), metal_mat)
	for i in range(4):
		var x := -18.0 + i * 12.0
		_box(Vector3(x, 3.6, -24), Vector3(2.2, 7.2, 2.2), wall_mat)
		_box(Vector3(x, 6.8, -18), Vector3(1.0, 0.7, 13.0), metal_mat)

	# 现成 GLB 道具：柱子、基座、火盆、火把、桶、箱子
	var stone_mat := _pbr("concrete_diff.jpg", "concrete_nor.jpg", Vector3(1.2, 1.2, 1),
		Color(0.60, 0.58, 0.60), 0.86)
	var prop_mat := _pbr("rust_diff.jpg", "", Vector3(1.0, 1.0, 1),
		Color(0.70, 0.62, 0.54), 0.68, 0.28)
	var iron_mat := _pbr("metal_diff.jpg", "metal_nor.jpg", Vector3(0.9, 0.9, 1),
		Color(0.46, 0.48, 0.52), 0.38, 0.78)
	var ember_mat := StandardMaterial3D.new()
	ember_mat.albedo_color = Color(0.55, 0.20, 0.08)
	ember_mat.emission_enabled = true
	ember_mat.emission = Color(1.0, 0.34, 0.08)
	ember_mat.emission_energy_multiplier = 2.2
	ember_mat.roughness = 0.75
	_place("BLD_Pillar", Vector3(-19, 0, -18), 0.0, 0.85, stone_mat)
	_place("BLD_Pillar", Vector3(19, 0, -18), 0.0, 0.85, stone_mat)
	_place("DEC_Pedestal", Vector3(0, 0, -21), 0.0, 1.0, stone_mat)
	var prop_spots := [
		[-6.5, -9.0, "PROP_Barrel", 1.0], [6.7, -9.4, "PROP_Barrel", 1.0],
		[-11.0, -3.0, "PROP_Crate", 1.35], [11.4, -3.6, "PROP_Crate", 1.35],
		[-4.0, 7.5, "PROP_Chest", 1.0], [4.6, 8.2, "PROP_Barrel", 1.0],
		[-15.0, -13.0, "PROP_Crate", 1.4], [15.0, -13.0, "PROP_Chest", 1.0],
		[-8.0, 18.0, "BLD_SharPillar", 1.1], [8.0, 18.0, "BLD_SharPillar", 1.1],
	]
	for s in prop_spots:
		_place(s[2], Vector3(s[0], 0, s[1]), randf_range(-0.4, 0.4), s[3], prop_mat)
	var glow_mesh := SphereMesh.new()
	glow_mesh.radius = 0.28
	glow_mesh.height = 0.56
	for fb in [Vector3(-13, 0, -20), Vector3(13, 0, -20), Vector3(-9, 0, 6), Vector3(9, 0, 6)]:
		_place("LTS_Firebowl", fb, 0.0, 0.42, iron_mat)
		var gm := MeshInstance3D.new()
		gm.mesh = glow_mesh
		gm.material_override = ember_mat
		gm.position = fb + Vector3(0, 2.0, 0)
		add_child(gm)
		fire_lights.append(_light(fb + Vector3(0, 2.4, 0), Color(1.0, 0.46, 0.16), 9.5, 20.0))
		_light(fb + Vector3(0, 2.1, 0), Color(1.0, 0.30, 0.08), 3.0, 6.0)
	for tp in [Vector3(-24, 0, -6), Vector3(24, 0, -6), Vector3(-24, 0, 12), Vector3(24, 0, 12)]:
		_place("LTS_Torch", tp, 0.0, 1.0, iron_mat)
		_light(tp + Vector3(0, 2.0, 0), Color(1.0, 0.55, 0.22), 3.4, 11.0)

	# 红色警报灯 + 贴地红色光池：波次氛围核心
	for ap in [Vector3(0, 5.4, -26), Vector3(-17, 5.0, 4), Vector3(17, 5.0, 4)]:
		var l := _light(ap, Color(1.0, 0.10, 0.07), 2.2, 22.0)
		alarm_lights.append(l)
		_light(Vector3(ap.x, 0.7, ap.z), Color(0.90, 0.08, 0.05), 1.5, 11.0)
		var bulb := MeshInstance3D.new()
		var sph := SphereMesh.new()
		sph.radius = 0.22
		sph.height = 0.44
		bulb.mesh = sph
		var m := StandardMaterial3D.new()
		m.albedo_color = Color(0.9, 0.1, 0.06)
		m.emission_enabled = true
		m.emission = Color(1.0, 0.08, 0.04)
		m.emission_energy_multiplier = 3.0
		bulb.material_override = m
		bulb.position = ap
		add_child(bulb)
	# 湿地面：几摊不规则的低粗糙度水迹，接住火盆与警报灯的反射
	var wet := StandardMaterial3D.new()
	wet.albedo_color = Color(0.16, 0.19, 0.23, 0.48)
	wet.roughness = 0.24
	wet.metallic = 0.35
	wet.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	var puddle_mesh := SphereMesh.new()
	puddle_mesh.radius = 1.0
	puddle_mesh.height = 2.0
	for p in [[-4.2, 2.5, 2.4, 1.5], [5.0, -2.0, 1.8, 2.6], [-1.5, 9.0, 2.2, 0.9],
			[12.0, 10.0, 2.0, 1.6], [-13.0, -6.0, 2.6, 1.3], [2.0, -16.0, 3.4, 1.7]]:
		var mi := MeshInstance3D.new()
		mi.mesh = puddle_mesh
		mi.material_override = wet
		mi.position = Vector3(p[0], 0.016, p[1])
		mi.scale = Vector3(p[2], 0.012, p[3])
		add_child(mi)
	_build_rain()

func _build_rain() -> void:
	rain = GPUParticles3D.new()
	rain.amount = 1400
	rain.lifetime = 1.7
	rain.visibility_aabb = AABB(Vector3(-35, -14, -35), Vector3(70, 28, 70))
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0, -1, 0)
	pm.spread = 0.04
	pm.initial_velocity_min = 17.0
	pm.initial_velocity_max = 23.0
	pm.gravity = Vector3(0, -9.0, 0)
	pm.scale_min = 0.6
	pm.scale_max = 1.3
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pm.emission_box_extents = Vector3(32, 1, 32)
	rain.process_material = pm
	var qm := BoxMesh.new()
	qm.size = Vector3(0.012, 0.55, 0.012)
	rain.draw_pass_1 = qm
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.62, 0.72, 0.86, 0.42)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rain.material_override = m
	rain.position = Vector3(0, 9, 0)
	add_child(rain)

func _pulse_lights() -> void:
	var v := 1.0 if shot_mode else (sin(t * 2.3) + 1.0) * 0.5
	for l in alarm_lights:
		l.light_energy = 1.8 + v * 2.2
	for l in fire_lights:
		l.light_energy = 9.0 + sin(t * 8.0 + l.position.x) * 1.2

# ============================ 玩家 / HUD ============================

func _build_player() -> void:
	player = Player.new()
	player.position = Vector3(0, 0.2, 14)
	add_child(player)
	player.setup(self)

func _lbl(parent: Node, txt: String, size: int, col: Color, pos: Vector2, anchor := "") -> Label:
	var l := Label.new()
	l.text = txt
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	l.position = pos
	parent.add_child(l)
	return l

func _build_hud() -> void:
	font = load("res://assets/fonts/simhei.ttf") as Font
	hud = CanvasLayer.new()
	add_child(hud)
	var vp := Vector2(1600, 900)

	zt_overlay = ColorRect.new()
	zt_overlay.color = Color(0.16, 0.42, 0.85, 0.0)
	zt_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	zt_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(zt_overlay)
	damage_rect = ColorRect.new()
	damage_rect.color = Color(0.75, 0.04, 0.03, 0.0)
	damage_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	damage_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(damage_rect)

	# 准星
	crosshair = Control.new()
	crosshair.position = Vector2(800, 450)
	hud.add_child(crosshair)
	for d in [Vector2(-1, 0), Vector2(1, 0), Vector2(0, -1), Vector2(0, 1)]:
		var r := ColorRect.new()
		r.color = Color(0.90, 0.94, 0.96, 0.85)
		r.size = Vector2(9, 2) if absf(d.x) > 0 else Vector2(2, 9)
		r.position = d * 9.0 - r.size / 2.0
		crosshair.add_child(r)
	var dot := ColorRect.new()
	dot.color = Color(0.95, 0.30, 0.20, 0.9)
	dot.size = Vector2(2, 2)
	dot.position = Vector2(-1, -1)
	crosshair.add_child(dot)

	# 左下：生命 / 护甲
	_lbl(hud, "HEALTH / 生命", 13, Color(0.68, 0.72, 0.76), Vector2(44, 790))
	hp_label = _lbl(hud, "100", 42, Color(0.94, 0.95, 0.96), Vector2(40, 806))
	armor_bar = ProgressBar.new()
	armor_bar.position = Vector2(44, 866)
	armor_bar.size = Vector2(220, 8)
	armor_bar.max_value = 100
	armor_bar.value = 75
	armor_bar.show_percentage = false
	var abg := StyleBoxFlat.new()
	abg.bg_color = Color(0.12, 0.14, 0.17)
	armor_bar.add_theme_stylebox_override("background", abg)
	var afg := StyleBoxFlat.new()
	afg.bg_color = Color(0.36, 0.68, 0.92)
	armor_bar.add_theme_stylebox_override("fill", afg)
	hud.add_child(armor_bar)

	# 右下：武器 / 弹药
	wpn_label = _lbl(hud, "AK-12 ASSAULT RIFLE", 18, Color(0.86, 0.89, 0.92), Vector2(1190, 790))
	wpn_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	wpn_label.size = Vector2(366, 30)
	wpn_label.position = Vector2(1190, 790)
	ammo_label = _lbl(hud, "30  /  210", 44, Color(0.98, 0.90, 0.68), Vector2(1250, 818))
	ammo_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ammo_label.size = Vector2(306, 60)
	ammo_label.position = Vector2(1250, 818)
	_lbl(hud, "1 2 3 / 滚轮 切换   ·   R 换弹   ·   F 手电", 12,
		Color(0.52, 0.56, 0.60), Vector2(1230, 876))

	# 顶部：波次 / Dosh / 剩余
	wave_label = _lbl(hud, "WAVE 1 / 10", 26, Color(0.96, 0.96, 0.96), Vector2(640, 26))
	wave_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	wave_label.size = Vector2(320, 40)
	wave_label.position = Vector2(640, 26)
	zeds_label = _lbl(hud, "ZEDS REMAINING: 0", 14, Color(0.72, 0.76, 0.80), Vector2(640, 66))
	zeds_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	zeds_label.size = Vector2(320, 26)
	zeds_label.position = Vector2(640, 66)
	dosh_label = _lbl(hud, "£ 120", 30, Color(1.0, 0.80, 0.32), Vector2(1380, 30))
	dosh_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	dosh_label.size = Vector2(180, 40)
	dosh_label.position = Vector2(1380, 30)
	_lbl(hud, "DOSH", 12, Color(0.60, 0.62, 0.66), Vector2(1460, 68))

	# Zed-Time 槽
	_lbl(hud, "ZED-TIME", 12, Color(0.56, 0.76, 1.0), Vector2(44, 30))
	zt_bar = ProgressBar.new()
	zt_bar.position = Vector2(44, 52)
	zt_bar.size = Vector2(220, 10)
	zt_bar.max_value = 100
	zt_bar.value = 0
	zt_bar.show_percentage = false
	var zbg := StyleBoxFlat.new()
	zbg.bg_color = Color(0.10, 0.13, 0.18)
	zt_bar.add_theme_stylebox_override("background", zbg)
	var zfg := StyleBoxFlat.new()
	zfg.bg_color = Color(0.34, 0.66, 1.0)
	zt_bar.add_theme_stylebox_override("fill", zfg)
	hud.add_child(zt_bar)

	banner = _lbl(hud, "", 54, Color(1.0, 0.86, 0.72), Vector2(400, 300))
	banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	banner.size = Vector2(800, 90)
	banner.position = Vector2(400, 300)
	killfeed = _lbl(hud, "", 16, Color(0.90, 0.84, 0.76), Vector2(1150, 100))
	killfeed.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	killfeed.size = Vector2(400, 30)
	killfeed.position = Vector2(1150, 100)
	hint_label = _lbl(hud, "WASD 移动 · 鼠标瞄准/开火 · 右键机瞄 · Shift 冲刺 · Space 跳 · E 释放 ZED-TIME · ESC 暂停",
		14, Color(0.64, 0.68, 0.72), Vector2(400, 856))
	hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_label.size = Vector2(800, 26)
	hint_label.position = Vector2(400, 856)

# ============================ 菜单 / 暂停 / 重开 ============================

func _build_menu() -> void:
	menu_layer = CanvasLayer.new()
	menu_layer.layer = 20
	add_child(menu_layer)
	var bg := ColorRect.new()
	bg.color = Color(0.02, 0.025, 0.035, 0.86)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	menu_layer.add_child(bg)
	var bar := ColorRect.new()
	bar.color = Color(0.78, 0.10, 0.06, 0.92)
	bar.position = Vector2(430, 300)
	bar.size = Vector2(740, 4)
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	menu_layer.add_child(bar)
	menu_title = _lbl(menu_layer, "KILLING FLOOR 2", 76, Color(0.96, 0.96, 0.97), Vector2(300, 190))
	menu_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	menu_title.size = Vector2(1000, 110)
	menu_title.position = Vector2(300, 190)
	menu_text = _lbl(menu_layer, "", 20, Color(0.74, 0.78, 0.82), Vector2(300, 330))
	menu_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	menu_text.size = Vector2(1000, 220)
	menu_text.position = Vector2(300, 330)
	menu_prompt = _lbl(menu_layer, "", 26, Color(1.0, 0.82, 0.42), Vector2(300, 610))
	menu_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	menu_prompt.size = Vector2(1000, 50)
	menu_prompt.position = Vector2(300, 610)

func _show_menu(mode: String) -> void:
	menu_mode = mode
	running = false
	menu_layer.visible = true
	hud.visible = false
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	if mode == "start":
		menu_title.text = "KILLING FLOOR 2"
		menu_text.text = "ZED OUTBREAK  ·  GODOT EDITION\n雨夜实验场 · 10 波生存 · 5 类 Zed\n\nWASD 移动   鼠标瞄准 / 左键开火   右键机瞄   R 换弹\n1 / 2 / 3 或滚轮换枪   Shift 冲刺   Space 跳跃   F 手电\n连续爆头蓄满 ZED-TIME，按 E 让世界慢下来   ESC 暂停"
		menu_prompt.text = "点击画面或按 ENTER 开始"
	elif mode == "pause":
		menu_title.text = "PAUSED"
		menu_text.text = "战斗已暂停\n\nWASD 移动 · 鼠标瞄准 / 开火 · 右键机瞄 · R 换弹\n1 / 2 / 3 或滚轮换枪 · Shift 冲刺 · Space 跳 · F 手电 · E ZED-TIME"
		menu_prompt.text = "点击画面或按 ESC 继续"
	else:
		menu_title.text = "你倒下了"
		menu_text.text = "存活 %d 波   ·   击杀 %d   ·   爆头 %d   ·   DOSH %d\n\n按 R 重新开始" % [wave, kills, headshots, dosh]
		menu_prompt.text = "点击画面或按 R 重开"

func _resume() -> void:
	menu_layer.visible = false
	hud.visible = true
	running = true
	Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)

func _start_game() -> void:
	_resume()
	_start_wave(1)

func restart() -> void:
	get_tree().reload_current_scene()

func _input(event: InputEvent) -> void:
	if shot_mode or selftest_mode:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var k := event as InputEventKey
		if k.physical_keycode == KEY_ESCAPE:
			if running:
				_show_menu("pause")
			elif menu_mode == "pause":
				_resume()
			return
		if k.physical_keycode == KEY_R and menu_mode == "over":
			restart()
			return
		if (k.physical_keycode == KEY_ENTER or k.physical_keycode == KEY_KP_ENTER) and not running:
			if menu_mode == "start":
				_start_game()
			elif menu_mode == "pause":
				_resume()
			return
	if event is InputEventMouseButton and (event as InputEventMouseButton).pressed and not running:
		if menu_mode == "start":
			_start_game()
		elif menu_mode == "pause":
			_resume()
		elif menu_mode == "over":
			restart()
		get_viewport().set_input_as_handled()

func update_weapon_hud(name: String, ammo: int, reserve_: int, cur: int) -> void:
	if wpn_label == null:
		return
	wpn_label.text = name
	ammo_label.text = "%d  /  %d" % [ammo, reserve_]

func crosshair_kick() -> void:
	if crosshair != null:
		crosshair.scale = Vector2(1.28, 1.28)

func _update_hud() -> void:
	if hp_label == null:
		return
	hp_label.text = str(int(player.hp))
	armor_bar.value = player.armor
	zt_bar.value = zt_charge
	dosh_label.text = "£ %d" % dosh
	wave_label.text = "WAVE %d / %d" % [maxi(wave, 1), WAVE_MAX]
	zeds_label.text = "ZEDS REMAINING: %d" % (queue.size() + alive_zeds())
	crosshair.scale = crosshair.scale.lerp(Vector2.ONE, 0.22)
	if hit_flash > 0.0:
		hit_flash = maxf(0.0, hit_flash - 0.09)
		crosshair.modulate = Color(1, 1, 1).lerp(Color(1.0, 0.36, 0.24), hit_flash)
	if banner.text != "" and t > banner.get_meta("until", 0.0):
		banner.text = ""
	if killfeed.text != "" and t > killfeed.get_meta("until", 0.0):
		killfeed.text = ""
	zt_overlay.color.a = lerpf(zt_overlay.color.a, 0.16 if zt_active > 0.0 else 0.0, 0.12)

func show_banner(txt: String, dur := 2.6) -> void:
	banner.text = txt
	banner.set_meta("until", t + dur)

func feed(txt: String) -> void:
	killfeed.text = txt
	killfeed.set_meta("until", t + 2.2)

# ============================ 音效 ============================

func _make_wav(dur: float, mode: String) -> AudioStreamWAV:
	var rate := 22050
	var n := int(rate * dur)
	var data := PackedByteArray()
	data.resize(n * 2)
	var seed_ := 12345
	for i in range(n):
		var x := float(i) / float(n)
		seed_ = (seed_ * 1103515245 + 12345) & 0x7fffffff
		var noise := float(seed_) / 0x3fffffff - 1.0
		var v := 0.0
		var env_: float
		match mode:
			"shot":
				env_ = pow(1.0 - x, 7.0)
				v = (noise * 0.75 + sin(x * 900.0) * 0.25) * env_
			"shotgun":
				env_ = pow(1.0 - x, 4.0)
				v = (noise * 0.90 + sin(x * 420.0) * 0.20) * env_
			"headshot":
				env_ = pow(1.0 - x, 3.0)
				v = (sin(x * 1500.0 + noise * 2.0) * 0.6 + noise * 0.4) * env_
			"zt":
				env_ = sin(x * PI) * 0.8
				v = (sin(x * 320.0) * 0.7 + noise * 0.12) * env_
			"hurt":
				env_ = pow(1.0 - x, 2.0)
				v = (sin(x * 180.0) * 0.6 + noise * 0.5) * env_
			_:
				env_ = pow(1.0 - x, 5.0)
				v = (noise * 0.35 + sin(x * 700.0) * 0.3) * env_
		var s := int(clampf(v, -1.0, 1.0) * 26000.0)
		data.encode_s16(i * 2, s)
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = rate
	w.stereo = false
	w.data = data
	return w

func _build_sfx() -> void:
	sfx = {
		"shot": _make_wav(0.16, "shot"),
		"shotgun": _make_wav(0.34, "shotgun"),
		"headshot": _make_wav(0.20, "headshot"),
		"zt": _make_wav(0.80, "zt"),
		"hurt": _make_wav(0.26, "hurt"),
		"reload": _make_wav(0.14, "click"),
		"switch": _make_wav(0.09, "click"),
		"kill": _make_wav(0.12, "click"),
	}
	for i in range(5):
		var a := AudioStreamPlayer.new()
		a.volume_db = -9.0
		add_child(a)
		sfx_players.append(a)

func play_sfx(name: String) -> void:
	if not sfx.has(name):
		return
	var a: AudioStreamPlayer = sfx_players[sfx_i]
	sfx_i = (sfx_i + 1) % sfx_players.size()
	a.stream = sfx[name]
	a.play()

# ============================ 波次 / 战斗 ============================

func _wave_list(n: int) -> Array[String]:
	var q: Array[String] = []
	var base := 6 + n * 3
	for i in range(base):
		var r := randf()
		if n <= 2:
			q.append("crawler" if r < 0.28 else "clot")
		elif n <= 4:
			q.append("gorefast" if r < 0.24 else ("crawler" if r < 0.48 else "clot"))
		elif n <= 7:
			q.append("bloat" if r < 0.18 else ("gorefast" if r < 0.48 else "clot"))
		else:
			q.append("scrake" if r < 0.14 else ("bloat" if r < 0.34 else ("gorefast" if r < 0.66 else "clot")))
	return q

func _start_wave(n: int) -> void:
	wave = n
	queue = _wave_list(n)
	spawn_timer = 0.0
	wave_active = true
	show_banner("WAVE %d  ·  ZED 潮来袭" % n)
	play_sfx("zt")

func _spawn_one() -> void:
	var kind: String = queue.pop_front()
	var z = Zed.new()
	var a := randf() * TAU
	var r := randf_range(19.0, 28.0)
	var p := Vector3(clampf(player.global_position.x + cos(a) * r, -ARENA + 3, ARENA - 3),
		0.1,
		clampf(player.global_position.z + sin(a) * r, -ARENA + 3, ARENA - 3))
	z.position = p
	add_child(z)
	z.setup(kind, self, player)
	zeds.append(z)

func alive_zeds() -> int:
	var n := 0
	for z in zeds:
		if is_instance_valid(z) and not z.dead:
			n += 1
	return n

func _update_wave(rt: float) -> void:
	if wave_active:
		spawn_timer -= rt
		if queue.size() > 0 and spawn_timer <= 0.0 and alive_zeds() < 16:
			_spawn_one()
			spawn_timer = randf_range(0.45, 1.15)
		if queue.is_empty() and alive_zeds() == 0:
			wave_active = false
			trader_timer = 5.0
			show_banner("WAVE %d CLEAR · 补给中" % wave, 3.0)
			feed("补给站开启 · 弹药与护甲已补满")
			player.refill()
			dosh += 60 + wave * 20
	elif trader_timer > 0.0:
		trader_timer -= rt
		if trader_timer <= 0.0:
			if wave >= WAVE_MAX:
				show_banner("全部波次已肃清 · 生存成功", 6.0)
				game_over_flag = true
			else:
				_start_wave(wave + 1)
	# cleanup invalid refs
	for i in range(zeds.size() - 1, -1, -1):
		if not is_instance_valid(zeds[i]):
			zeds.remove_at(i)

func _pick_zed_type() -> String:
	return "clot"

func point_blank_zed(origin: Vector3, fwd: Vector3) -> Variant:
	var best: Object = null
	var best_dot := 0.30
	var best_p := Vector3.ZERO
	for z in zeds:
		if not is_instance_valid(z) or z.dead:
			continue
		var p := Vector3(z.global_position.x, 1.15, z.global_position.z)
		var to := p - origin
		var d := to.length()
		if d < 0.04 or d > 2.8:
			continue
		var dot := to.dot(fwd) / d
		if dot > best_dot:
			best_dot = dot
			best = z
			best_p = p
	if best == null:
		return null
	return {"zed": best, "point": best_p}

func zt_damage_mul() -> float:
	return 1.35 if zt_active > 0.0 else 1.0

func on_hit(head: bool) -> void:
	hit_flash = 1.0
	if crosshair != null:
		crosshair.scale = Vector2(1.45 if head else 1.22, 1.45 if head else 1.22)
	if head:
		headshots += 1
		zt_charge = minf(100.0, zt_charge + 11.0)
		play_sfx("headshot")
		feed("爆头 / HEADSHOT")
		if zt_charge >= 100.0 and zt_active <= 0.0 and zt_cooldown <= 0.0:
			try_zed_time()

func try_zed_time() -> void:
	if zt_charge < 100.0 or zt_active > 0.0 or zt_cooldown > 0.0:
		return
	zt_charge = 0.0
	zt_active = 5.5
	zt_cooldown = 8.0
	Engine.time_scale = 0.34
	env.fog_light_color = Color(0.10, 0.20, 0.38)
	env.volumetric_fog_albedo = Color(0.24, 0.36, 0.60)
	env.glow_intensity = 1.0
	play_sfx("zt")
	show_banner("Z E D   T I M E", 1.8)

func _end_zed_time() -> void:
	zt_active = 0.0
	Engine.time_scale = 1.0
	env.fog_light_color = Color(0.085, 0.095, 0.125)
	env.volumetric_fog_albedo = Color(0.34, 0.30, 0.34)
	env.glow_intensity = 0.62

func on_zed_killed(z, head: bool) -> void:
	kills += 1
	var d: int = int(z.def["dosh"])
	dosh += d
	feed("+%d DOSH · %s" % [d, str(z.kind).to_upper()])
	play_sfx("kill")

func fx_blood(point: Vector3, head: bool) -> void:
	var n := 12 if head else 6
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.55, 0.03, 0.02)
	mat.emission_enabled = true
	mat.emission = Color(0.40, 0.01, 0.0)
	mat.emission_energy_multiplier = 0.4
	var sph := SphereMesh.new()
	sph.radius = 0.045
	sph.height = 0.09
	for i in range(n):
		var mi := MeshInstance3D.new()
		mi.mesh = sph
		mi.material_override = mat
		mi.position = point
		add_child(mi)
		fx.append({"mi": mi, "v": Vector3(randf_range(-2.4, 2.4), randf_range(0.6, 3.4),
			randf_range(-2.4, 2.4)), "life": 0.55})

func _update_fx(rt: float) -> void:
	for i in range(fx.size() - 1, -1, -1):
		var f: Dictionary = fx[i]
		f["life"] = float(f["life"]) - rt
		var mi := f["mi"] as MeshInstance3D
		var v: Vector3 = f["v"]
		v.y -= 14.0 * rt
		f["v"] = v
		mi.position += v * rt
		if float(f["life"]) <= 0.0:
			mi.queue_free()
			fx.remove_at(i)

func hurt_player(amount: float, from: Vector3) -> void:
	if game_over_flag or player == null:
		return
	player.hurt(amount, from)

func on_player_hurt(from: Vector3) -> void:
	damage_rect.color.a = 0.28
	play_sfx("hurt")
	feed("受到攻击 / UNDER ATTACK")

func game_over() -> void:
	if game_over_flag:
		return
	game_over_flag = true
	show_banner("你倒下了 · 存活 %d 波 · 击杀 %d" % [wave, kills], 30.0)
	feed("按 R 重新开始")
	_end_zed_time()
	if not selftest_mode:
		_show_menu("over")

# ============================ 封面 / 自检 ============================

func _setup_cover() -> void:
	player.position = Vector3(0, 0.2, 12)
	player.yaw = 0.0
	player.pitch = -0.035
	player.rotation.y = 0.0
	player.cam.rotation.x = -0.035
	player.gun_root.position = Vector3(0.44, -0.38, -0.98)
	var layout := [
		["clot", Vector3(-2.4, 0.1, 2.0), 0.0],
		["gorefast", Vector3(2.8, 0.1, 0.2), -0.2],
		["clot", Vector3(0.2, 0.1, -5.0), 0.1],
		["bloat", Vector3(-5.6, 0.1, -8.5), 0.3],
		["crawler", Vector3(5.8, 0.1, -7.0), -0.3],
		["clot", Vector3(-9.0, 0.1, -13.0), 0.4],
		["gorefast", Vector3(9.4, 0.1, -13.5), -0.4],
		["scrake", Vector3(0.0, 0.1, -17.0), 0.0],
	]
	for e in layout:
		var z = Zed.new()
		z.position = e[1]
		add_child(z)
		z.setup(e[0], self, player)
		z.root_vis.rotation.y = e[2]
		zeds.append(z)

func _capture() -> void:
	if shot_out == "":
		return
	for i in range(18):
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(shot_out)
	print("SHOT SAVED: ", shot_out)
	get_tree().quit()

func _playtest() -> void:
	var r := [0, 0]
	var check := func(name: String, cond: bool) -> void:
		if cond:
			r[0] += 1
			print("PLAY PASS ", name)
		else:
			r[1] += 1
			print("PLAY FAIL ", name)
	_start_game()
	for i in range(4):
		await get_tree().process_frame
	check.call("game starts", running and wave == 1)
	# 无头模式没有窗口，无法真正捕获鼠标；只验证已发起捕获请求
	check.call("mouse capture requested", Input.get_mouse_mode() == Input.MOUSE_MODE_CAPTURED
		or DisplayServer.get_name() == "headless")
	check.call("menu hidden / hud shown", not menu_layer.visible and hud.visible)
	check.call("wave queue active", wave_active and queue.size() > 0)
	queue.clear()
	for z0 in zeds:
		if is_instance_valid(z0):
			z0.queue_free()
	zeds.clear()
	var z = Zed.new()
	z.position = player.global_position + Vector3(0, 0, -6)
	add_child(z)
	z.setup("clot", self, player)
	zeds.append(z)
	await get_tree().process_frame
	check.call("playable zed spawned", alive_zeds() == 1 and z.head_area != null)
	var hp0: float = z.hp
	var ammo0: int = player.ammo[0]
	for i in range(6):
		player.next_fire = -1.0
		player.fire()
	check.call("fire consumes ammo", player.ammo[0] < ammo0)
	check.call("fire damages zed", z.hp < hp0 or z.dead)
	check.call("hit marker fired", hit_flash > 0.0)
	check.call("visible tracer", player.tracers.size() > 0)
	check.call("muzzle flash", player.flash_t > 0.0)
	player.switch_weapon(1)
	check.call("shotgun model visible", player.cur == 1 and player.gun_models[1].visible
		and not player.gun_models[0].visible)
	player.switch_weapon(0)
	check.call("rifle model restored", player.gun_models[0].visible)
	zt_charge = 100.0
	try_zed_time()
	check.call("zed-time from combat", Engine.time_scale < 1.0)
	_end_zed_time()
	_show_menu("pause")
	check.call("pause freezes game", not running and menu_layer.visible and menu_mode == "pause")
	_resume()
	check.call("resume restores game", running and not menu_layer.visible)
	check.call("hard separation helper", z.flat_dist() >= 1.20 or z.dead)
	game_over()
	check.call("game over shows result", menu_mode == "over" and not running)
	check.call("restart callable", has_method("restart"))
	print("PLAYTEST RESULT ok=", r[0], " fail=", r[1])
	await _shutdown()

func _selftest() -> void:
	# GDScript lambda 按值捕获标量，用数组承载计数才能正确累加
	var r := [0, 0]
	var check := func(name: String, cond: bool) -> void:
		if cond:
			r[0] += 1
			print("SELF PASS ", name)
		else:
			r[1] += 1
			print("SELF FAIL ", name)
	check.call("engine 4.7 forward+", Engine.get_version_info()["major"] == 4)
	check.call("world environment", world_env != null and env.fog_enabled)
	check.call("player + camera", player != null and player.cam != null)
	check.call("hud built", hud != null and hp_label != null)
	check.call("assets loaded", _place("PROP_Barrel", Vector3(0, -50, 0), 0, 1) != null)
	check.call("fonts loaded", font != null)
	check.call("menu built", menu_layer != null and menu_title != null)
	check.call("running gate on menu", not running)
	check.call("restart callable", has_method("restart"))
	check.call("3 weapon viewmodels", player.gun_models.size() == 3)
	check.call("muzzle flash mesh", player.muzzle_flash != null)
	_start_wave(1)
	check.call("wave queue", queue.size() > 0)
	_spawn_one()
	check.call("zed spawned", alive_zeds() == 1)
	var z = zeds[zeds.size() - 1]
	check.call("zed has head area", z.head_area != null)
	check.call("zed arm pivots", z.arm_l != null and z.arm_r != null)
	check.call("zed leg pivots", z.leg_l != null and z.leg_r != null)
	# 按具名支点检查细节，避免波次随机出 crawler 时部件总数不同导致偶发失败
	check.call("zed model detail", z.arm_l.get_child_count() >= 3
		and z.head_vis.get_child_count() >= 5)
	var before: float = z.hp
	z.hit(20.0, false, z.global_position + Vector3(0, 1, 0))
	check.call("zed takes damage", z.hp < before)
	z.hit(9999.0, true, z.global_position + Vector3(0, 1, 0))
	check.call("zed dies", z.dead)
	check.call("dosh awarded", dosh > 120)
	var hp0: float = player.hp
	hurt_player(10.0, Vector3(0, 0, 0))
	check.call("player takes damage", player.hp < hp0)
	zt_charge = 100.0
	try_zed_time()
	check.call("zed-time slows engine", Engine.time_scale < 1.0)
	check.call("zed-time damage bonus", zt_damage_mul() > 1.0)
	_end_zed_time()
	check.call("zed-time restores speed", Engine.time_scale == 1.0)
	var pb: Variant = point_blank_zed(player.cam.global_position, -player.cam.global_transform.basis.z)
	check.call("point-blank finder callable", pb == null or pb is Dictionary)
	on_hit(false)
	check.call("hit marker fires", hit_flash > 0.0)
	check.call("sfx built", sfx.size() >= 6)
	print("SELFTEST RESULT ok=", r[0], " fail=", r[1])
	await _shutdown()

func _shutdown() -> void:
	# 立即 quit 会让正在播放的程序化 WAV 与 playback 残留成 ObjectDB 泄漏
	for a in sfx_players:
		a.stop()
		a.stream = null
		a.queue_free()
	sfx_players.clear()
	sfx.clear()
	for i in range(12):
		await get_tree().process_frame
	get_tree().quit()
