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
const Ally := preload("res://scripts/ally.gd")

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
var liveplay_mode := false
var live_out := "C:/Users/sinwang/WorkBuddy/2026-12-02-15-01-12/kf2-web/godot/_work/liveplay"
var live_round := 1
var live_seconds := 45.0
var inputprobe_mode := false
var inputprobe_out := ""
var facing_out := ""
var squad_out := ""
var probe_events: Array[String] = []
var charprobe_mode := false
var running: bool = false
var menu_mode: String = "start"
var hit_flash := 0.0
var supply_open := false
var supply_layer: CanvasLayer
var supply_cards: Array[ColorRect] = []
var damage_mul := 1.0
var combo := 0
var combo_t := 0.0
var dmg_dir_label: Label
var dmg_dir_t := 0.0
var boss_label: Label
var zt_ability_label: Label
var zt_abilities_active := false

const SUPPLY := [
	{"title": "OVERPRESSURE / 高压弹", "desc": "全武器伤害强化\n递减叠加，上限 ×1.30", "col": Color(0.86, 0.28, 0.20)},
	{"title": "PLATING / 装甲板", "desc": "护甲 +50（上限 150）\n正面硬扛精英波", "col": Color(0.32, 0.66, 0.98)},
	{"title": "FIELD KIT / 野战补给", "desc": "弹药与生命补满\nZED-TIME 蓄能 +30", "col": Color(0.36, 0.82, 0.46)},
]

var env: Environment
var sky: Sky
var world_env: WorldEnvironment
var ground_mat: StandardMaterial3D
var player: Node3D
var font: Font
var font_body: Font
var zeds: Array = []
var allies: Array = []
var ally_panels: Array = []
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
var supply_tip: Label
var supply_bought := false
var hint_t := 0.0
const FIELD_COST := 250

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
		if a == "--charprobe":
			charprobe_mode = true
		if a.begins_with("--liveplay="):
			liveplay_mode = true
			live_out = a.substr(11)
		if a.begins_with("--round="):
			live_round = int(a.substr(8))
		if a.begins_with("--seconds="):
			live_seconds = float(a.substr(10))
		if a.begins_with("--inputprobe="):
			inputprobe_mode = true
			inputprobe_out = a.substr(13)
		if a == "--facing":
			facing_out = "C:/Users/sinwang/WorkBuddy/2026-12-02-15-01-12/kf2-web/godot/_work/facing.png"
			shot_out = facing_out
			shot_mode = true
		if a == "--assetprobe":
			shot_out = "C:/Users/sinwang/WorkBuddy/2026-12-02-15-01-12/kf2-web/godot/_work/assets.png"
			shot_mode = true
			charprobe_mode = true
		if a == "--squad":
			squad_out = "C:/Users/sinwang/WorkBuddy/2026-12-02-15-01-12/kf2-web/godot/_work/squad.png"
			shot_out = squad_out
			shot_mode = true
	_setup_world()
	_build_arena()
	_build_player()
	_build_allies()
	_build_hud()
	_build_sfx()
	_build_menu()
	_build_supply()
	_make_ui_passthrough()
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	var menu_shot := false
	var supply_shot := false
	for a in OS.get_cmdline_user_args():
		if a == "--menu":
			menu_shot = true
		if a == "--supply":
			supply_shot = true
	if shot_mode and menu_shot:
		_show_menu("start")
	elif shot_mode and supply_shot:
		menu_layer.visible = false
		_show_supply()
		hud.visible = false
	elif shot_mode or selftest_mode or playtest_mode or liveplay_mode:
		menu_layer.visible = false
	if shot_mode:
		if charprobe_mode:
			_char_probe()
		elif facing_out != "":
			_facing_probe()
		elif squad_out != "":
			_squad_probe()
		elif not menu_shot:
			_setup_cover()
		hud.visible = false
		for a in OS.get_cmdline_user_args():
			if a == "--nogun":
				player.gun_root.visible = false
	elif selftest_mode:
		_selftest()
	elif playtest_mode:
		_playtest()
	elif liveplay_mode:
		_liveplay()
	else:
		_show_menu("start")
	print("GODOT KF2 READY wave=", wave, " zeds=", zeds.size(), " assets=", 10)
	await _capture()
	if inputprobe_mode:
		await _inputprobe()

func probe(s: String) -> void:
	if inputprobe_mode:
		probe_events.append(s)

# 捕获鼠标时指针被固定在屏幕中心，而准星的 5 个 ColorRect / 各种 Label 默认
# MOUSE_FILTER_STOP，正好盖住中心，会把 MouseMotion 与 MouseButton 全吞掉，
# 玩家因此转不了视角也开不了枪。HUD/菜单/补给一律只显示不拦截输入；
# 菜单与补给卡片的点击在 _input 层用坐标判断，本就不依赖 GUI 命中。
func _all_ui_passthrough() -> bool:
	for layer in [hud, menu_layer, supply_layer]:
		if layer == null:
			continue
		for n in layer.find_children("*", "Control", true, false):
			if (n as Control).mouse_filter != Control.MOUSE_FILTER_IGNORE:
				return false
	return true

func _make_ui_passthrough() -> void:
	for layer in [hud, menu_layer, supply_layer]:
		if layer == null:
			continue
		for n in layer.find_children("*", "Control", true, false):
			(n as Control).mouse_filter = Control.MOUSE_FILTER_IGNORE

func _inputprobe() -> void:
	# 真·输入链路探针：真实窗口、真实 OS 输入，记录每一层收到的事件与游戏状态
	var f := FileAccess.open(inputprobe_out, FileAccess.WRITE)
	var t0 := Time.get_ticks_msec()
	var last := 0.0
	while (Time.get_ticks_msec() - t0) < 28000:
		await get_tree().process_frame
		var el := float(Time.get_ticks_msec() - t0) / 1000.0
		if el - last < 0.25:
			continue
		last = el
		if f == null:
			continue
		f.store_line("STATE %.2f running=%s menu=%s focus=%s mousemode=%d yaw=%.3f pitch=%.3f firing=%s ammo=%d hp=%.0f wpn=%d wave=%d kills=%d pos=(%.1f,%.1f)" % [
			el, str(running), menu_mode, str(DisplayServer.window_is_focused()),
			Input.get_mouse_mode(), player.yaw, player.pitch, str(player.firing),
			player.ammo[player.cur], player.hp, player.cur, wave, kills,
			player.global_position.x, player.global_position.z])
		for e in probe_events:
			f.store_line("EV %.2f %s" % [el, e])
		probe_events.clear()
		f.flush()
	if f != null:
		f.close()
	get_tree().quit()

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
	_update_hud(rt)
	if rain != null and player != null:
		rain.global_position = player.global_position + Vector3(0, 9, 0)
	damage_rect.color.a = maxf(0.0, damage_rect.color.a - rt * 1.8)

# ============================ 世界与后处理 ============================

func _setup_world() -> void:
	env = Environment.new()
	# Poly Haven CC0 夜景 HDRI：真实照片级天空 + 基于图像的环境光与反射
	sky = Sky.new()
	var pm := PanoramaSkyMaterial.new()
	pm.panorama = load("res://assets/hdri/dresden_station_night_2k.hdr")
	pm.energy_multiplier = 0.155
	sky.sky_material = pm
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.sky_rotation = Vector3(0, 1.15, 0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 1.0
	env.ambient_light_energy = 1.08
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	# 美术向：压掉 HDRI 灯带/枪口焰的高光溢出，把动态范围留给暗部层次
	env.tonemap_exposure = 1.02
	env.tonemap_white = 2.4
	env.glow_enabled = true
	env.glow_intensity = 0.40
	env.glow_bloom = 0.06
	env.glow_hdr_threshold = 1.28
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

## Poly Haven 1k PBR 三件套：diff(albedo) / nor_gl(normal) / arm(AO+Rough+Metal)
## arm 的三个通道分别接到 ao/roughness/metallic，比单张 diffuse 真实得多。
func _pbr(id: String, uv: Vector3, tint := Color(1, 1, 1), rough_mul := 1.0,
		metal_mul := 1.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	var base := "res://assets/textures/" + id
	m.albedo_texture = load(base + "_diff.jpg")
	m.albedo_color = tint
	m.uv1_scale = uv
	m.normal_enabled = true
	m.normal_texture = load(base + "_nor_gl.jpg")
	m.normal_scale = 0.85
	var arm: Texture2D = load(base + "_arm.jpg")
	m.ao_enabled = true
	m.ao_texture = arm
	m.ao_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_RED
	m.ao_light_affect = 0.85
	m.roughness_texture = arm
	m.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_GREEN
	m.roughness = rough_mul
	m.metallic_texture = arm
	m.metallic_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_BLUE
	m.metallic = metal_mul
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
		# layer 1 供玩家/Zed 物理碰撞，layer 16 参与 hitscan，掩体才能真正挡子弹
		sb.collision_layer = 1 | 16
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = size
		cs.shape = bs
		sb.add_child(cs)
		sb.position = pos
		add_child(sb)
	return mi

## Poly Haven glTF 自带完整 PBR 贴图，不再需要材质覆盖。
func _place(id: String, pos: Vector3, rot: float, scl: float) -> Node3D:
	var ps: PackedScene = load("res://assets/models/%s/%s.gltf" % [id, id])
	if ps == null:
		return null
	var n := ps.instantiate() as Node3D
	n.position = pos
	n.rotation.y = rot
	n.scale = Vector3.ONE * scl
	add_child(n)
	for mi in n.find_children("*", "MeshInstance3D", true, false):
		(mi as MeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	return n

## 美术调色：CC0 模型自带的白色/高饱和 albedo 在雨夜里会过曝成塑料玩具，
## 复制它的 PBR 材质后乘一个暗冷色，保留 normal/ARM 细节。
func _tint_model(n: Node3D, col: Color, rough := -1.0) -> void:
	if n == null:
		return
	for mi in n.find_children("*", "MeshInstance3D", true, false):
		var m0 := mi as MeshInstance3D
		if m0.mesh == null:
			continue
		for si in range(m0.mesh.get_surface_count()):
			var src := m0.get_surface_override_material(si)
			if src == null:
				src = m0.mesh.surface_get_material(si)
			if not (src is StandardMaterial3D):
				continue
			var mat := (src as StandardMaterial3D).duplicate() as StandardMaterial3D
			mat.albedo_color = mat.albedo_color * col
			if rough > 0.0:
				mat.roughness = rough
			m0.set_surface_override_material(si, mat)

## 水迹/贴花用的径向渐隐 alpha：硬边椭圆在湿地面上会变成「贴歪的白地砖」。
func _soft_mask() -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		for x in range(64):
			var d := Vector2(x - 31.5, y - 31.5).length() / 31.5
			var a: float = clampf(1.0 - d, 0.0, 1.0)
			a = a * a * (3.0 - 2.0 * a)
			img.set_pixel(x, y, Color(1, 1, 1, a))
	return ImageTexture.create_from_image(img)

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
	# 换成带污渍/裂纹的脏沥青，降 metallic，避免地面被 HDRI 照成一整片镜面白斑
	ground_mat = _pbr("asphalt_03", Vector3(12, 12, 1),
		Color(0.52, 0.55, 0.60), 0.74, 0.18)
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

	var wall_mat := _pbr("concrete_block_wall", Vector3(7, 2.2, 1), Color(0.64, 0.64, 0.66))
	var rust_mat := _pbr("rusty_metal_02", Vector3(3, 2, 1), Color(0.86, 0.78, 0.72))
	# 掩体的菱形防滑纹在近景会变成一整块抢眼的亮板：压暗、放大纹理减少重复
	var metal_mat := _pbr("metal_plate", Vector3(1.2, 1.2, 1), Color(0.46, 0.50, 0.56))
	# 平台压暗到接近湿沥青，避免矩形亮板在夜景里像贴歪的白地砖
	var plat_mat := _pbr("dirty_concrete", Vector3(4, 3, 1), Color(0.40, 0.42, 0.46), 0.58, 0.28)
	var H := 7.0
	for side in [-1.0, 1.0]:
		_box(Vector3(0, H / 2.0, side * ARENA), Vector3(ARENA * 2.0, H, 0.8), wall_mat)
		_box(Vector3(side * ARENA, H / 2.0, 0), Vector3(0.8, H, ARENA * 2.0), wall_mat)
	# 中央下沉平台 + 排水沟，形成可辨识的战场中心
	_box(Vector3(0, 0.06, -6), Vector3(13, 0.12, 11), plat_mat, false)
	# 掩体与工业结构
	for p in [Vector3(-9, 0, -13), Vector3(9, 0, -13), Vector3(-13, 0, 2),
			Vector3(13, 0, 2), Vector3(-6, 0, 15), Vector3(6, 0, 15)]:
		_box(p + Vector3(0, 0.9, 0), Vector3(2.2, 1.8, 2.2), metal_mat)
	for i in range(4):
		var x := -18.0 + i * 12.0
		_box(Vector3(x, 3.6, -24), Vector3(2.2, 7.2, 2.2), wall_mat)
		_box(Vector3(x, 6.8, -18), Vector3(1.0, 0.7, 13.0), metal_mat)

	# Poly Haven CC0 模型：全部自带 PBR 贴图，替换原来无贴图的解包 GLB
	for p in [[-6.5, -9.0, 0.3], [6.7, -9.4, -0.4], [-4.0, 7.5, 0.8], [4.6, 8.2, -0.2],
			[-15.0, -13.0, 0.5], [15.0, -13.0, -0.6], [-21.0, 4.0, 0.2], [21.0, -4.0, 0.9]]:
		_place("Barrel_01", Vector3(p[0], 0, p[1]), p[2], 1.4)
	for p in [[-11.0, -3.0, 0.4], [11.4, -3.6, -0.3], [-8.0, 18.0, 0.7], [8.0, 18.0, -0.5],
			[-19.0, -18.0, 0.2], [19.0, -18.0, -0.4]]:
		_place("wooden_military_crate", Vector3(p[0], 0, p[1]), p[2], 1.3)
	for p in [[-9.0, -16.0, 0.0], [9.0, -16.0, 0.0], [-16.0, 10.0, PI / 2.0], [16.0, 10.0, PI / 2.0]]:
		_place("concrete_road_barrier", Vector3(p[0], 0, p[1]), p[2], 1.0)
	for p in [[-23.0, -8.0, 0.3], [23.0, -8.0, -0.5], [-23.0, 14.0, 0.8], [23.0, 14.0, 0.1]]:
		_place("propane_tank", Vector3(p[0], 0, p[1]), p[2], 2.4)
	_place("ammo_box", Vector3(-2.6, 0.0, -9.0), 0.2, 4.5)
	_place("ammo_box", Vector3(2.8, 0.0, -9.0), -0.3, 4.5)
	_place("medical_box", Vector3(-3.2, 0.0, 3.4), 0.4, 2.6)
	_place("medical_box", Vector3(3.4, 0.0, 3.6), -0.2, 2.6)
	# 工业吊灯：模型从原点向下垂，挂在 6.2m 高处
	for lp in [Vector3(-12, 6.2, -12), Vector3(12, 6.2, -12), Vector3(0, 6.2, 6),
			Vector3(-18, 6.2, 12), Vector3(18, 6.2, 12)]:
		_place("hanging_industrial_lamp", lp, 0.0, 1.5)
		_light(lp + Vector3(0, -2.0, 0), Color(1.0, 0.78, 0.52), 5.0, 14.0)
	# 墙面管道组，只放两处避免 106 mesh 的组被大规模实例化；压暗成湿冷的锈铁色
	_tint_model(_place("modular_pipes", Vector3(-30.0, 0.6, -10.0), PI / 2.0, 1.4),
		Color(0.38, 0.42, 0.50), 0.84)
	_tint_model(_place("modular_pipes", Vector3(30.0, 0.6, 8.0), -PI / 2.0, 1.4),
		Color(0.38, 0.42, 0.50), 0.84)
	# 新一轮美术资源：路灯造纵深剪影，工具箱/垃圾袋/湿滑牌补地面细节
	var grate := _pbr("metal_grate_rusty", Vector3(2, 1, 1), Color(0.44, 0.46, 0.50), 0.82, 0.42)
	for g in [Vector3(0, 0.025, -13.2), Vector3(0, 0.025, 1.2),
			Vector3(-8.4, 0.025, -6), Vector3(8.4, 0.025, -6)]:
		_box(g, Vector3(3.4, 0.05, 0.9), grate, false)
	for sl in [Vector3(-24, 0, -22), Vector3(24, 0, -22),
			Vector3(-24, 0, 20), Vector3(24, 0, 20)]:
		_tint_model(_place("street_lamp_01", sl, 0.0, 1.15), Color(0.62, 0.66, 0.74), 0.8)
		_light(sl + Vector3(0, 4.4, 0), Color(1.0, 0.72, 0.46), 2.6, 15.0)
	for p in [[-11.8, -12.2, 0.3], [12.2, 12.6, -0.5], [-20.0, 6.0, 0.9]]:
		_place("metal_tool_chest", Vector3(p[0], 0, p[1]), p[2], 1.0)
	for p in [[-5.2, 0.6, 0.2], [7.4, -7.0, -0.6]]:
		_place("WetFloorSign_01", Vector3(p[0], 0, p[1]), p[2], 1.25)
	for p in [[-27.0, -2.0, 0.4], [26.5, 3.0, -0.3], [14.0, 24.0, 0.8]]:
		_place("trashbag", Vector3(p[0], 0, p[1]), p[2], 1.35)

	var ember_mat := StandardMaterial3D.new()
	ember_mat.albedo_color = Color(0.55, 0.20, 0.08)
	ember_mat.emission_enabled = true
	ember_mat.emission = Color(1.0, 0.34, 0.08)
	ember_mat.emission_energy_multiplier = 2.2
	ember_mat.roughness = 0.75
	var glow_mesh := SphereMesh.new()
	glow_mesh.radius = 0.28
	glow_mesh.height = 0.56
	for fb in [Vector3(-13, 0, -20), Vector3(13, 0, -20), Vector3(-9, 0, 6), Vector3(9, 0, 6)]:
		_place("Barrel_01", fb, 0.0, 1.4)
		var gm := MeshInstance3D.new()
		gm.mesh = glow_mesh
		gm.material_override = ember_mat
		gm.position = fb + Vector3(0, 1.32, 0)
		add_child(gm)
		fire_lights.append(_light(fb + Vector3(0, 1.7, 0), Color(1.0, 0.46, 0.16), 9.5, 20.0))
		_light(fb + Vector3(0, 1.4, 0), Color(1.0, 0.30, 0.08), 3.0, 6.0)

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
	# 湿地面：柔和渐隐的水迹贴片接住火盆与警报灯的反射；
	# 原来是压扁的球体 + 硬边 alpha，会形成一整块斜切亮白「地砖」
	var wet := StandardMaterial3D.new()
	wet.albedo_texture = _soft_mask()
	wet.albedo_color = Color(0.32, 0.37, 0.44, 0.34)
	wet.roughness = 0.26
	wet.metallic = 0.22
	wet.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	var puddle_mesh := PlaneMesh.new()
	puddle_mesh.size = Vector2(2, 2)
	for p in [[-4.2, 2.5, 2.4, 1.5], [5.0, -2.0, 1.8, 2.6], [-1.5, 9.0, 2.2, 0.9],
			[12.0, 10.0, 2.0, 1.6], [-13.0, -6.0, 2.6, 1.3], [2.0, -16.0, 3.4, 1.7]]:
		var mi := MeshInstance3D.new()
		mi.mesh = puddle_mesh
		mi.material_override = wet
		mi.position = Vector3(p[0], 0.014, p[1])
		mi.scale = Vector3(p[2], 1, p[3])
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
		l.light_energy = 3.0 + v * 3.4
	for l in fire_lights:
		l.light_energy = 9.0 + sin(t * 8.0 + l.position.x) * 1.2

# ============================ 玩家 / HUD ============================

func _build_player() -> void:
	player = Player.new()
	player.position = Vector3(0, 0.2, 14)
	add_child(player)
	player.setup(self)

func _build_allies() -> void:
	# 三名职业化队友，登场位置按玩家朝向的编队槽位铺开
	for d in KFAlly.defs():
		var a = Ally.new()
		var slot: Vector3 = d["slot"]
		# 登场在玩家侧后方，别挡住第一人称准星
		a.position = player.global_position + Vector3(slot.x, 0, -slot.z)
		add_child(a)
		a.setup(d, self, player)
		allies.append(a)

func refill_squad() -> void:
	for a in allies:
		if is_instance_valid(a):
			# 先救起再补满：revive() 自带 55% 血量，反序会把满血覆盖成半血
			if a.down:
				a.revive()
			a.hp = float(a.def["hp"])

func _lbl(parent: Node, txt: String, size: int, col: Color, pos: Vector2, anchor := "") -> Label:
	var l := Label.new()
	l.text = txt
	# 站酷庆科黄油体是装饰标题体，小字会糊成一团：≤22px 的正文/标签用清晰黑体
	l.add_theme_font_override("font", font_body if (font_body != null and size <= 22) else font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	l.position = pos
	parent.add_child(l)
	return l

## HUD 面板：低透明度深色玻璃 + 一条强调色边，把调试式浮字收进有层级的界面
func _panel(parent: Node, pos: Vector2, sz: Vector2, accent: Color,
		alpha := 0.52, edge := "top") -> void:
	var bg := ColorRect.new()
	bg.color = Color(0.025, 0.038, 0.055, alpha)
	bg.position = pos
	bg.size = sz
	parent.add_child(bg)
	var line := ColorRect.new()
	line.color = accent
	if edge == "left":
		line.position = pos
		line.size = Vector2(3, sz.y)
	else:
		line.position = pos
		line.size = Vector2(sz.x, 2)
	parent.add_child(line)

func _build_hud() -> void:
	font = load("res://assets/fonts/ZCOOLQingKeHuangYou-Regular.ttf") as Font
	font_body = load("res://assets/fonts/NotoSansSC-Subset.ttf") as Font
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
	_panel(hud, Vector2(34, 772), Vector2(252, 118), Color(0.86, 0.20, 0.14), 0.52, "left")
	_lbl(hud, "HEALTH / 生命", 14, Color(0.76, 0.80, 0.84), Vector2(50, 780))
	hp_label = _lbl(hud, "100", 46, Color(0.96, 0.97, 0.98), Vector2(46, 804))
	armor_bar = ProgressBar.new()
	armor_bar.position = Vector2(44, 866)
	armor_bar.size = Vector2(220, 8)
	armor_bar.max_value = 150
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
	_panel(hud, Vector2(1176, 780), Vector2(384, 112), Color(0.96, 0.76, 0.32), 0.50)
	wpn_label = _lbl(hud, "", 18, Color(0.86, 0.89, 0.92), Vector2(1190, 790))
	wpn_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	wpn_label.size = Vector2(366, 30)
	wpn_label.position = Vector2(1190, 790)
	ammo_label = _lbl(hud, "", 44, Color(0.98, 0.90, 0.68), Vector2(1250, 818))
	ammo_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	ammo_label.size = Vector2(306, 60)
	ammo_label.position = Vector2(1250, 818)
	_lbl(hud, "1 2 3 / 滚轮 切换   ·   R 换弹   ·   F 手电", 12,
		Color(0.52, 0.56, 0.60), Vector2(1230, 876))

	# 顶部：波次 / Dosh / 剩余
	_panel(hud, Vector2(640, 18), Vector2(320, 84), Color(0.80, 0.16, 0.10), 0.50)
	wave_label = _lbl(hud, "WAVE 1 / 10", 26, Color(0.96, 0.96, 0.96), Vector2(640, 26))
	wave_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	wave_label.size = Vector2(320, 40)
	wave_label.position = Vector2(640, 26)
	zeds_label = _lbl(hud, "ZEDS REMAINING: 0", 14, Color(0.72, 0.76, 0.80), Vector2(640, 66))
	zeds_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	zeds_label.size = Vector2(320, 26)
	zeds_label.position = Vector2(640, 66)
	_panel(hud, Vector2(1352, 20), Vector2(208, 72), Color(1.0, 0.76, 0.30), 0.46)
	dosh_label = _lbl(hud, "£ 120", 30, Color(1.0, 0.80, 0.32), Vector2(1380, 30))
	dosh_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	dosh_label.size = Vector2(180, 40)
	dosh_label.position = Vector2(1380, 30)
	_lbl(hud, "DOSH", 12, Color(0.60, 0.62, 0.66), Vector2(1460, 68))

	# Zed-Time 槽
	_panel(hud, Vector2(34, 22), Vector2(248, 54), Color(0.34, 0.66, 1.0), 0.46)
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

	# 横幅上移一点、缩小，避免大字正好压在中景 Zed 身上
	banner = _lbl(hud, "", 42, Color(1.0, 0.86, 0.72), Vector2(400, 226))
	banner.add_theme_font_override("font", font_body)
	banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	banner.size = Vector2(800, 80)
	banner.position = Vector2(400, 226)
	killfeed = _lbl(hud, "", 16, Color(0.90, 0.84, 0.76), Vector2(1150, 100))
	killfeed.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	killfeed.size = Vector2(400, 30)
	killfeed.position = Vector2(1150, 100)
	dmg_dir_label = _lbl(hud, "", 22, Color(1.0, 0.42, 0.30), Vector2(600, 392))
	dmg_dir_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	dmg_dir_label.size = Vector2(400, 36)
	dmg_dir_label.position = Vector2(600, 392)
	# 底部常驻操作提示是最大的视觉噪音：缩短、压淡，开局 7 秒后淡出
	hint_label = _lbl(hud, "WASD 移动   鼠标瞄准 / 左键开火   R 换弹   Shift 冲刺   E ZED-TIME",
		15, Color(0.62, 0.68, 0.74), Vector2(300, 852))
	hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_label.size = Vector2(1000, 30)
	hint_label.position = Vector2(300, 852)
	# 小队面板：三人的名字 / 职业 / 细血条
	_panel(hud, Vector2(34, 652), Vector2(252, 102), Color(0.36, 0.72, 0.62), 0.46, "left")
	_lbl(hud, "SQUAD / 小队", 12, Color(0.68, 0.76, 0.82), Vector2(44, 668))
	for i in range(KFAlly.defs().size()):
		var ad: Dictionary = KFAlly.defs()[i]
		var ay := 694.0 + i * 26.0
		var nl := _lbl(hud, "%s  %s" % [ad["name"], ad["perk"]], 14,
			ad["col"], Vector2(44, ay))
		var sqbg := ColorRect.new()
		sqbg.color = Color(0.10, 0.12, 0.15)
		sqbg.position = Vector2(44, ay + 19)
		sqbg.size = Vector2(220, 6)
		hud.add_child(sqbg)
		var sqbar := ColorRect.new()
		sqbar.color = ad["col"]
		sqbar.position = Vector2(44, ay + 19)
		sqbar.size = Vector2(220, 6)
		hud.add_child(sqbar)
		ally_panels.append({"name": nl, "bar": sqbar})
	# BOSS 血条 + ZED-TIME 三职业能力条（和网页版 BossBar / ztAbilities 对齐）
	# 顶部信息分层：波次面板 → BOSS 血条 → 三职业能力条，不再互相压字
	boss_label = _lbl(hud, "", 20, Color(1.0, 0.42, 0.30), Vector2(500, 112))
	boss_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	boss_label.size = Vector2(600, 30)
	zt_ability_label = _lbl(hud, "", 16, Color(0.58, 0.86, 1.0), Vector2(450, 148))
	zt_ability_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	zt_ability_label.size = Vector2(700, 28)
	# 开局就用真实武器数值刷新 HUD，不再显示硬编码的旧弹匣数
	var w0: Dictionary = player.WEAPONS[player.cur]
	update_weapon_hud(str(w0["name"]), player.ammo[player.cur], player.reserve[player.cur], player.cur)

# ============================ 菜单 / 暂停 / 重开 ============================

func _build_menu() -> void:
	menu_layer = CanvasLayer.new()
	menu_layer.layer = 20
	add_child(menu_layer)
	# 菜单不再是一整块黑幕：用实机封面做视觉主体，压冷色 + 暗角式遮罩
	var cover := TextureRect.new()
	cover.texture = load("res://cover.png")
	cover.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	cover.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	cover.set_anchors_preset(Control.PRESET_FULL_RECT)
	cover.modulate = Color(0.52, 0.60, 0.72, 1.0)
	menu_layer.add_child(cover)
	var bg := ColorRect.new()
	bg.color = Color(0.02, 0.025, 0.035, 0.58)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	menu_layer.add_child(bg)
	var lower := ColorRect.new()
	lower.color = Color(0.01, 0.015, 0.025, 0.34)
	lower.position = Vector2(0, 440)
	lower.size = Vector2(1600, 460)
	menu_layer.add_child(lower)
	var bar := ColorRect.new()
	bar.color = Color(0.82, 0.14, 0.08, 0.95)
	bar.position = Vector2(430, 306)
	bar.size = Vector2(740, 3)
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	menu_layer.add_child(bar)
	menu_title = _lbl(menu_layer, "KILLING FLOOR 2", 84, Color(0.98, 0.97, 0.96), Vector2(300, 186))
	menu_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	menu_title.size = Vector2(1000, 120)
	menu_title.position = Vector2(300, 186)
	menu_text = _lbl(menu_layer, "", 22, Color(0.88, 0.91, 0.94), Vector2(300, 330))
	menu_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	menu_text.size = Vector2(1000, 240)
	menu_text.position = Vector2(300, 330)
	menu_text.add_theme_constant_override("line_separation", 12)
	menu_prompt = _lbl(menu_layer, "", 28, Color(1.0, 0.84, 0.46), Vector2(300, 610))
	menu_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	menu_prompt.size = Vector2(1000, 56)
	menu_prompt.position = Vector2(300, 610)
	menu_prompt.add_theme_font_override("font", font_body)

func _build_supply() -> void:
	supply_layer = CanvasLayer.new()
	supply_layer.layer = 15
	supply_layer.visible = false
	add_child(supply_layer)
	var shade := ColorRect.new()
	shade.color = Color(0.01, 0.015, 0.025, 0.70)
	shade.set_anchors_preset(Control.PRESET_FULL_RECT)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	supply_layer.add_child(shade)
	var title := _lbl(supply_layer, "WAVE CLEAR  ·  选择一项强化", 42,
		Color(1.0, 0.90, 0.74), Vector2(300, 176))
	title.add_theme_font_override("font", font_body)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.size = Vector2(1000, 76)
	title.position = Vector2(300, 176)
	var subtitle := _lbl(supply_layer, "ZED OUTBREAK  ·  每波仅可选一项  ·  战地采买不占选择", 17,
		Color(0.62, 0.70, 0.78), Vector2(300, 252))
	subtitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	subtitle.size = Vector2(1000, 30)
	for i in range(SUPPLY.size()):
		var c: Dictionary = SUPPLY[i]
		var x := 130.0 + i * 460.0
		var card := ColorRect.new()
		# 深色玻璃 + 强调色顶边，比三块纯色板更像正式界面
		card.color = Color(0.045, 0.062, 0.085, 0.93)
		card.position = Vector2(x, 320)
		card.size = Vector2(420, 320)
		supply_layer.add_child(card)
		supply_cards.append(card)
		var edge := ColorRect.new()
		edge.color = c["col"]
		edge.position = Vector2.ZERO
		edge.size = Vector2(420, 5)
		card.add_child(edge)
		var num := _lbl(card, str(i + 1), 64, c["col"], Vector2(24, 16))
		var head := _lbl(card, str(c["title"]), 26, Color(0.98, 0.98, 0.99), Vector2(24, 108))
		head.size = Vector2(372, 50)
		var body := _lbl(card, str(c["desc"]), 19, Color(0.90, 0.93, 0.96), Vector2(24, 182))
		body.size = Vector2(372, 100)
		body.add_theme_constant_override("line_separation", 8)
		_lbl(card, "按 %d 选择" % (i + 1), 17, c["col"], Vector2(24, 276))
	supply_tip = _lbl(supply_layer, "", 20,
		Color(0.92, 0.84, 0.62), Vector2(300, 690))
	supply_tip.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	supply_tip.size = Vector2(1000, 40)
	supply_tip.position = Vector2(300, 690)

func _refresh_supply_tip() -> void:
	if supply_tip == null:
		return
	var buy := "按 F 花 £%d 补给弹药 + 装甲" % FIELD_COST
	if supply_bought:
		buy = "本波战地采买已完成"
	elif dosh < FIELD_COST:
		buy = "DOSH 不足 £%d" % FIELD_COST
	supply_tip.text = "按 1 / 2 / 3 或点击卡片选择  ·  " + buy + "  ·  DOSH £%d" % dosh

func _buy_field_supply() -> void:
	if not supply_open or supply_bought:
		return
	if dosh < FIELD_COST:
		feed("DOSH 不足 · 需要 £%d" % FIELD_COST)
		play_sfx("switch")
		return
	dosh -= FIELD_COST
	supply_bought = true
	# refill() 会把装甲重置成 75：满甲玩家买补给反而掉到 115，先把装甲留住
	var kept_armor: float = player.armor
	player.refill()
	player.armor = minf(150.0, maxf(kept_armor, 75.0) + 40.0)
	feed("战地采买 · 弹药 / 生命补满 / 装甲 +40")
	play_sfx("reload")
	_refresh_supply_tip()

func _show_supply() -> void:
	supply_open = true
	supply_bought = false
	supply_layer.visible = true
	_refresh_supply_tip()
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	show_banner("WAVE %d CLEAR" % wave, 2.0)
	play_sfx("zt")

func _choose_supply(i: int) -> void:
	if not supply_open:
		return
	supply_open = false
	supply_layer.visible = false
	Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)
	match i:
		0:
			# 原本每波无上限 +0.18，10 波能叠到 2.6x，越打越无聊；改成递减并封顶
			damage_mul = minf(1.30, damage_mul + maxf(0.04, 0.16 - (damage_mul - 1.0) * 0.35))
			feed("已装配高压弹 · 伤害 x%.2f" % damage_mul)
		1:
			player.armor = minf(150.0, player.armor + 50.0)
			feed("装甲板已安装 · ARMOR %d" % int(player.armor))
		_:
			# 同样别让「补给」把已经攒到 150 的装甲洗回 75
			var kept_armor: float = player.armor
			player.refill()
			player.armor = maxf(kept_armor, 75.0)
			player.heal(35.0)
			zt_charge = minf(100.0, zt_charge + 30.0)
			feed("野战补给已领取 · 弹药与生命补满")
	refill_squad()
	play_sfx("switch")
	trader_timer = 2.4

func grade() -> String:
	var score: float = float(wave) * 12.0 + float(kills) * 1.6 + float(headshots) * 2.4 \
		+ float(player.hp) * 0.22 + float(player.armor) * 0.12
	if score >= 240.0:
		return "S"
	elif score >= 170.0:
		return "A"
	elif score >= 100.0:
		return "B"
	return "C"

func _show_menu(mode: String) -> void:
	menu_mode = mode
	running = false
	menu_layer.visible = true
	hud.visible = false
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	# running=false 后 _unhandled_input 会直接 return，松键事件收不到；
	# 主动清掉扳机/机瞄状态，否则暂停或重开后会自动持续开火
	if player != null:
		player.firing = false
		player.pressed = false
		player.ads = false
	if mode == "start":
		menu_title.text = "KILLING FLOOR 2"
		menu_text.text = "ZED OUTBREAK  ·  GODOT EDITION\n雨夜实验场 · 10 波生存 · 8 类 Zed · 最终波 BOSS · 3 名 AI 队友\n\nWASD 移动   鼠标瞄准 / 左键开火   右键机瞄   R 换弹\n1 / 2 / 3 或滚轮换枪   Shift 冲刺   Space 跳跃   F 手电\nREYES / FOSTER / TANAKA 自动跟随索敌，靠近可救起倒地队友\n命中与爆头蓄满 ZED-TIME，按 E 让世界慢下来   ESC 暂停"
		menu_prompt.text = "点击画面或按 ENTER 开始"
	elif mode == "pause":
		menu_title.text = "PAUSED"
		menu_text.text = "战斗已暂停\n\nWASD 移动 · 鼠标瞄准 / 开火 · 右键机瞄 · R 换弹\n1 / 2 / 3 或滚轮换枪 · Shift 冲刺 · Space 跳 · F 手电 · E ZED-TIME"
		menu_prompt.text = "点击画面或按 ESC 继续"
	else:
		menu_title.text = "评级 %s" % grade()
		menu_text.text = "存活 %d 波   ·   击杀 %d   ·   爆头 %d   ·   DOSH %d\n伤害强化 x%.2f   ·   最终生命 %d\n\n按 R 重新开始" % [wave, kills, headshots, dosh, damage_mul, int(player.hp)]
		menu_prompt.text = "点击画面或按 R 重开"
	if mode != "pause":
		supply_open = false
		if supply_layer != null:
			supply_layer.visible = false
	elif supply_layer != null:
		supply_layer.visible = supply_open

func _resume() -> void:
	menu_layer.visible = false
	hud.visible = true
	running = true
	Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)

func _start_game() -> void:
	_resume()
	hint_t = 0.0
	_start_wave(1)

func restart() -> void:
	get_tree().reload_current_scene()

func _input(event: InputEvent) -> void:
	probe("_input " + event.get_class())
	if shot_mode or selftest_mode:
		return
	if supply_open:
		if event is InputEventKey and event.pressed and not event.echo:
			var sk := event as InputEventKey
			if sk.physical_keycode == KEY_ESCAPE:
				_show_menu("pause")
				get_viewport().set_input_as_handled()
				return
			if sk.physical_keycode == KEY_1:
				_choose_supply(0)
			elif sk.physical_keycode == KEY_2:
				_choose_supply(1)
			elif sk.physical_keycode == KEY_3:
				_choose_supply(2)
			elif sk.physical_keycode == KEY_F:
				_buy_field_supply()
		elif event is InputEventMouseButton and (event as InputEventMouseButton).pressed:
			var mp: Vector2 = (event as InputEventMouseButton).position
			for i in range(supply_cards.size()):
				if Rect2(supply_cards[i].position, supply_cards[i].size).has_point(mp):
					_choose_supply(i)
					break
		get_viewport().set_input_as_handled()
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

func _update_hud(rt: float = 0.016) -> void:
	if hp_label == null:
		return
	hp_label.text = str(int(player.hp))
	# 操作提示只在开局露一会儿，之后让画面干净
	if running:
		hint_t += rt
	if hint_label != null:
		hint_label.modulate.a = clampf(1.0 - maxf(0.0, hint_t - 7.0) / 2.0, 0.0, 1.0)
	armor_bar.value = player.armor
	zt_bar.value = zt_charge
	dosh_label.text = "£ %d" % dosh
	wave_label.text = "WAVE %d / %d" % [maxi(wave, 1), WAVE_MAX]
	zeds_label.text = "ZEDS REMAINING: %d" % (queue.size() + alive_zeds())
	for i in range(ally_panels.size()):
		if i >= allies.size():
			break
		var a = allies[i]
		var p: Dictionary = ally_panels[i]
		var k := clampf(a.hp / float(a.def["hp"]), 0.0, 1.0)
		(p["bar"] as ColorRect).size.x = 220.0 * k
		(p["bar"] as ColorRect).color = Color(0.92, 0.24, 0.18) if a.down else a.def["col"]
		(p["name"] as Label).text = "%s  %s" % [a.def["name"], "DOWN · 靠近救起" if a.down else a.def["perk"]]
	var boss: Variant = _boss_zed()
	if boss == null:
		boss_label.text = ""
	else:
		var bk: float = clampf(boss.hp / boss.max_hp, 0.0, 1.0)
		var blocks: int = int(round(bk * 20.0))
		boss_label.text = "HANS VOLTER  ·  %s%s  %d%%" % [
			"█".repeat(blocks), "░".repeat(20 - blocks), int(bk * 100.0)]
	# 所有衰减改成按真实时间，避免 120fps 与 60fps 下反馈时长差一倍
	crosshair.scale = crosshair.scale.lerp(Vector2.ONE, clampf(rt * 12.0, 0.0, 1.0))
	if hit_flash > 0.0:
		hit_flash = maxf(0.0, hit_flash - rt * 4.5)
		crosshair.modulate = Color(1, 1, 1).lerp(Color(1.0, 0.36, 0.24), hit_flash)
	if banner.text != "" and t > banner.get_meta("until", 0.0):
		banner.text = ""
	if killfeed.text != "" and t > killfeed.get_meta("until", 0.0):
		killfeed.text = ""
	zt_overlay.color.a = lerpf(zt_overlay.color.a, 0.16 if zt_active > 0.0 else 0.0,
		clampf(rt * 7.0, 0.0, 1.0))
	if combo_t > 0.0:
		combo_t -= rt
		if combo_t <= 0.0:
			combo = 0
	if dmg_dir_label != null and dmg_dir_t > 0.0:
		dmg_dir_t -= rt
		dmg_dir_label.modulate.a = clampf(dmg_dir_t * 1.6, 0.0, 1.0)
		if dmg_dir_t <= 0.0:
			dmg_dir_label.text = ""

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
	# 第一波给 7 只而不是 9 只：真人刚上手要有适应鼠标与后坐力的窗口
	var base := 4 + n * 3
	for i in range(base):
		var r := randf()
		if n <= 2:
			q.append("crawler" if r < 0.28 else "clot")
		elif n <= 4:
			q.append("gorefast" if r < 0.24 else ("crawler" if r < 0.48 else "clot"))
		elif n <= 7:
			q.append("bloat" if r < 0.14 else ("slasher" if r < 0.30
				else ("rioter" if r < 0.40 else ("gorefast" if r < 0.62 else "clot"))))
		else:
			q.append("scrake" if r < 0.12 else ("rioter" if r < 0.26
				else ("slasher" if r < 0.42 else ("bloat" if r < 0.56
				else ("gorefast" if r < 0.80 else "clot")))))
	# 每 5 波一个精英节点：固定两只 Scrake + 一只防暴怪作为波次高潮
	if n % 5 == 0:
		q.append("scrake")
		q.append("scrake")
		q.append("rioter")
	# 最终波 BOSS：HANS VOLTER，与网页版的 Boss 波对应
	if n == WAVE_MAX:
		q.append("hans")
	return q

func _start_wave(n: int) -> void:
	wave = n
	queue = _wave_list(n)
	spawn_timer = 0.0
	wave_active = true
	if n == WAVE_MAX:
		show_banner("FINAL WAVE  ·  HANS VOLTER 出现", 3.6)
	elif n % 5 == 0:
		show_banner("ELITE WAVE %d  ·  重型目标出现" % n, 3.4)
	else:
		show_banner("WAVE %d  ·  ZED 潮来袭" % n)
	play_sfx("zt")

func _spawn_one() -> void:
	var kind: String = queue.pop_front()
	var z = Zed.new()
	var a := randf() * TAU
	# 原来在 19~28m 外刷怪，加上慢速追击后玩家永远只能看到远处几个小点；
	# 收进 12~20m，让 Zed 真正进入视野、形成波次压迫
	var r := randf_range(12.0, 20.0)
	var p := Vector3(clampf(player.global_position.x + cos(a) * r, -ARENA + 3, ARENA - 3),
		0.1,
		clampf(player.global_position.z + sin(a) * r, -ARENA + 3, ARENA - 3))
	z.position = p
	add_child(z)
	z.setup(kind, self, player)
	if zt_abilities_active:
		z.set_marked(true)
	zeds.append(z)

func alive_zeds() -> int:
	var n := 0
	for z in zeds:
		if is_instance_valid(z) and not z.dead:
			n += 1
	return n

func _boss_zed() -> Variant:
	for z in zeds:
		if is_instance_valid(z) and not z.dead and bool(z.def.get("boss", false)):
			return z
	return null

func _update_wave(rt: float) -> void:
	if wave_active:
		spawn_timer -= rt
		if queue.size() > 0 and spawn_timer <= 0.0 and alive_zeds() < 16:
			_spawn_one()
			# 后期刷怪节奏收紧，避免 20 只怪排成一条慢慢滴的队列
			var pace := clampf(1.0 - float(wave - 1) * 0.06, 0.55, 1.0)
			spawn_timer = randf_range(0.42, 1.0) * pace
		if queue.is_empty() and alive_zeds() == 0:
			wave_active = false
			trader_timer = 0.0
			dosh += 60 + wave * 20
			_show_supply()
	elif supply_open:
		pass   # 等玩家做补给决策，波次不推进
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
	return (1.35 if zt_active > 0.0 else 1.0) * damage_mul

func _charge_zt(v: float) -> void:
	zt_charge = minf(100.0, zt_charge + v)
	if zt_charge >= 100.0 and zt_active <= 0.0 and zt_cooldown <= 0.0:
		try_zed_time()

func on_hit(head: bool) -> void:
	hit_flash = 1.0
	if crosshair != null:
		crosshair.scale = Vector2(1.45 if head else 1.22, 1.45 if head else 1.22)
	# 正常交火也能攒出 ZED-TIME，爆头只是加速，不再把核心演出锁在爆头后面
	_charge_zt(8.0 if head else 2.6)
	if head:
		headshots += 1
		play_sfx("headshot")
		feed("爆头 / HEADSHOT")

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
	_activate_squad_zt()

## ZED-TIME 三职业小队能力：与网页版 SCAN / BULWARK / TRIAGE 对齐，每个都有可见演出
func _activate_squad_zt() -> void:
	zt_abilities_active = true
	zt_ability_label.text = "REYES · SCAN     FOSTER · BULWARK     TANAKA · TRIAGE"
	# SCAN：所有 Zed 泛冷蓝轮廓光，被标记目标额外吃伤害
	for z in zeds:
		if is_instance_valid(z) and not z.dead:
			z.set_marked(true)
	# BULWARK：护甲直接抬一截，队友脚下出现蓝色护环
	player.armor = minf(150.0, player.armor + 28.0)
	for a in allies:
		if is_instance_valid(a):
			_fx_ring(a.global_position, Color(0.32, 0.70, 1.0))
	# TRIAGE：玩家与全队回血，绿色治疗粒子上升
	player.heal(22.0)
	for a in allies:
		if is_instance_valid(a):
			a.hp = minf(float(a.def["hp"]), a.hp + float(a.def["hp"]) * 0.35)
			_fx_heal(a.global_position)
	_fx_heal(player.global_position)
	feed("SCAN + BULWARK + TRIAGE 已激活")

func _end_squad_zt() -> void:
	zt_abilities_active = false
	zt_ability_label.text = ""
	for z in zeds:
		if is_instance_valid(z):
			z.set_marked(false)

func _end_zed_time() -> void:
	zt_active = 0.0
	Engine.time_scale = 1.0
	env.fog_light_color = Color(0.085, 0.095, 0.125)
	env.volumetric_fog_albedo = Color(0.34, 0.30, 0.34)
	env.glow_intensity = 0.62
	_end_squad_zt()

func on_zed_killed(z, head: bool) -> void:
	kills += 1
	_charge_zt(6.0)
	if combo_t > 0.0:
		combo += 1
	else:
		combo = 1
	combo_t = 2.4
	var d: int = int(z.def["dosh"])
	dosh += d
	var txt := "+%d DOSH · %s" % [d, str(z.kind).to_upper()]
	if combo >= 3:
		txt = "x%d CHAIN  ·  " % combo + txt
	feed(txt)
	if bool(z.def.get("boss", false)):
		show_banner("HANS VOLTER DOWN  ·  +%d DOSH" % d, 3.2)
		zt_charge = minf(100.0, zt_charge + 40.0)
	play_sfx("kill")

## TRIAGE 的绿色治疗粒子（无重力、缓慢上升）
func _fx_heal(pos: Vector3) -> void:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.30, 1.0, 0.55)
	mat.emission_enabled = true
	mat.emission = Color(0.16, 0.95, 0.42)
	mat.emission_energy_multiplier = 1.8
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var sph := SphereMesh.new()
	sph.radius = 0.05
	sph.height = 0.10
	for i in range(9):
		var mi := MeshInstance3D.new()
		mi.mesh = sph
		mi.material_override = mat
		mi.position = pos + Vector3(randf_range(-0.55, 0.55),
			randf_range(0.25, 1.45), randf_range(-0.55, 0.55))
		add_child(mi)
		fx.append({"mi": mi, "v": Vector3(0, randf_range(1.1, 2.2), 0),
			"life": 0.85, "gravity": 0.0})

## BULWARK 的蓝色地面护环（扩散 + 淡出式短演出）
func _fx_ring(pos: Vector3, col: Color) -> void:
	var mi := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.86
	torus.outer_radius = 1.02
	torus.rings = 24
	mi.mesh = torus
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 2.0
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	mi.position = pos + Vector3(0, 0.06, 0)
	add_child(mi)
	fx.append({"mi": mi, "v": Vector3.ZERO, "life": 0.9,
		"gravity": 0.0, "grow": 1.4})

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
		v.y -= float(f.get("gravity", 14.0)) * rt
		f["v"] = v
		mi.position += v * rt
		if f.has("grow"):
			mi.scale += Vector3.ONE * float(f["grow"]) * rt
		if float(f["life"]) <= 0.0:
			mi.queue_free()
			fx.remove_at(i)

func hurt_player(amount: float, from: Vector3, victim: Object = null) -> void:
	if game_over_flag or player == null:
		return
	if victim != null and victim != player and victim.has_method("hurt"):
		victim.hurt(amount, from)
		return
	player.hurt(amount, from)

## Zed 选目标时把未倒地的队友也算进来，小队才真的能分担仇恨
func nearest_victim(pos: Vector3) -> Node3D:
	var best := pos.distance_to(player.global_position)
	var found: Node3D = player
	for a in allies:
		if not is_instance_valid(a) or a.down:
			continue
		var d := pos.distance_to(a.global_position)
		if d < best:
			best = d
			found = a
	return found

func on_player_hurt(from: Vector3) -> void:
	damage_rect.color.a = 0.28
	play_sfx("hurt")
	# 把世界坐标的来袭方向换算到玩家本地坐标，给出可读的方位提示
	if dmg_dir_label != null:
		var rel: Vector3 = from - player.global_position
		var local: Vector3 = (player.global_transform.basis.inverse() * rel).normalized()
		var side := "右侧来袭" if local.x > 0.0 else "左侧来袭"
		var front := "后方来袭" if local.z > 0.0 else "正面来袭"
		dmg_dir_label.text = "受击 · " + (side if absf(local.x) > absf(local.z) else front)
		dmg_dir_t = 1.1
		dmg_dir_label.modulate.a = 1.0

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
	player.gun_root.position = Vector3(0.38, -0.33, -0.88)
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
		# 实机里 look_at 会把 Zed 节点转到 PI（-Z 指向玩家），root_vis 再叠 FACE_YAW。
		# 封面不走 _physics_process，必须手动复现这套朝向，否则整排 Zed 背对镜头。
		z.rotation.y = PI
		z.root_vis.rotation.y = PI + e[2]
		zeds.append(z)

func _squad_probe() -> void:
	# 小队定妆照：队友在前、Zed 在后，一图验证「队友回来了 + 全员朝向正确」
	player.position = Vector3(0, 0.2, 16)
	player.yaw = 0.0
	player.pitch = -0.045
	player.rotation.y = 0.0
	player.cam.rotation.x = -0.045
	player.gun_root.visible = false
	for i in range(allies.size()):
		var a = allies[i]
		a.position = Vector3(-4.0 + i * 4.0, 0.0, 10.0)
		a.rotation.y = PI
		a.root_vis.rotation.y = KFAlly.FACE_YAW
		a._update_bar()
		print("SQUAD ", i, " ", a.def["name"], " ", a.def["perk"])
	for i in range(4):
		var z = Zed.new()
		z.position = Vector3(-6.0 + i * 4.0, 0.1, 2.0)
		add_child(z)
		z.setup("clot" if i % 2 == 0 else "gorefast", self, player)
		zeds.append(z)
		z.look_at(Vector3(0, 0.1, 16), Vector3.UP)

func _facing_probe() -> void:
	# 朝向诊断：同一只 Zed 用三种旋转摆一排，强制 look_at 玩家，一图定出正确朝向
	player.position = Vector3(0, 0.2, 12)
	player.yaw = 0.0
	player.pitch = -0.05
	player.rotation.y = 0.0
	player.cam.rotation.x = -0.05
	player.gun_root.visible = false
	for i in range(3):
		var z = Zed.new()
		z.position = Vector3(-4.2 + i * 4.2, 0.1, 5.0)
		add_child(z)
		z.setup("clot", self, player)
		zeds.append(z)
		z.look_at(Vector3(player.position.x, 0.1, player.position.z), Vector3.UP)
		if i == 1:
			z.root_vis.rotation.y = PI
		elif i == 2:
			z.char_model.rotation.y = PI
		print("FACING case ", i, " pos=", z.position)

func _char_probe() -> void:
	# 资源定标展台：候选 CC0 角色并排 + 1.8m 参考柱，一图比较贴图/分色/动画
	player.position = Vector3(0, 0.2, 17)
	player.yaw = 0.0
	player.pitch = -0.06
	player.rotation.y = 0.0
	player.cam.rotation.x = -0.06
	player.gun_root.visible = false
	var ids: Array[String] = ["Zombie_Male", "Zombie_Female",
		"Soldier_Male", "Soldier_Female", "BlueSoldier_Male"]
	for i in range(ids.size()):
		var id: String = ids[i]
		var ps: PackedScene = load("res://assets/characters/%s.glb" % id)
		if ps == null:
			continue
		var n := ps.instantiate() as Node3D
		var col := i % 6
		var row := i / 6
		n.position = Vector3(-10.0 + col * 4.0, 0.0, 8.0 - row * 6.0)
		add_child(n)
		for ap in n.find_children("*", "AnimationPlayer", true, false):
			var p := ap as AnimationPlayer
			var clip := ""
			for a in p.get_animation_list():
				if a.ends_with("Idle") or a == "ZombieIdle" or a == "idle":
					clip = a
					break
			if clip != "":
				p.play(clip)
			break
		var ref := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.10, 1.8, 0.10)
		ref.mesh = bm
		ref.position = n.position + Vector3(1.3, 0.9, 0)
		add_child(ref)
		print("CHARPROBE ", i, " ", id)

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

# parse_input_event 只更新 Input 单例的键状态，窗口未聚焦时不会派发到 viewport，
# 所以同一个事件额外直接送进真实的 _input / _unhandled_input 处理链。
func _live_key(code: int, down: bool) -> void:
	var e := InputEventKey.new()
	e.physical_keycode = code
	e.keycode = code
	e.pressed = down
	Input.parse_input_event(e)
	_input(e)
	if player != null:
		player._unhandled_input(e)

func _live_mouse(button: int, down: bool) -> void:
	var e := InputEventMouseButton.new()
	e.button_index = button
	e.pressed = down
	e.position = Vector2(800, 450)
	Input.parse_input_event(e)
	if player != null:
		player._unhandled_input(e)

func _live_shot(path: String) -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(path)

# 真实渲染窗口下的「上手试玩」：注入真实键鼠事件、按真实帧推进、定时抓帧与遥测。
# 与 --playtest 的区别是不直接调游戏函数，走完整的输入 → physics → hitscan → HUD 链路。
func _liveplay() -> void:
	_start_game()
	Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)
	DirAccess.make_dir_recursive_absolute(live_out)
	var dir := live_out.trim_suffix("/")
	var start_ms := Time.get_ticks_msec()
	var last_telem := -1.0
	var next_shot := 0.0
	var shot_i := 0
	var held: Dictionary = {}
	var firing := false
	var manual_look := false
	var frames: Array[String] = []
	var log := FileAccess.open(dir + "/telemetry.txt", FileAccess.WRITE)
	var peak_zeds := 0
	var min_hp := 100.0
	var stuck_t := 0.0
	var last_pos := player.global_position
	var events: Array[String] = []
	var locked: Object = null
	var switch_done := -1
	var last_reload := -10.0
	print("LIVEPLAY BEGIN round=", live_round, " seconds=", live_seconds, " out=", dir)
	var set_key := func(code: int, want: bool) -> void:
		var was: bool = held.get(code, false)
		if was != want:
			_live_key(code, want)
			held[code] = want
	while true:
		await get_tree().process_frame
		var el := float(Time.get_ticks_msec() - start_ms) / 1000.0
		if el >= live_seconds or game_over_flag:
			break
		# --- 补给界面：真实按键做三选一 ---
		if supply_open:
			# 试玩机器人也要花掉溢出的 DOSH，否则经济闭环根本没被走到
			if dosh >= FIELD_COST + 60:
				_buy_field_supply()
				events.append("%.1fs field supply (dosh %d)" % [el, dosh])
			var pick := (live_round + wave) % 3 + 1
			_choose_supply(pick - 1)
			events.append("%.1fs supply pick %d (wave %d)" % [el, pick, wave])
			await _live_shot("%s/shot_%02d_supply.png" % [dir, shot_i])
			frames.append("shot_%02d_supply.png" % shot_i)
			shot_i += 1
			next_shot = el + 3.0
			continue
		# --- 锁定一个目标直到打死，避免多目标贴脸时每帧切换导致视角震荡 ---
		if locked != null and (not is_instance_valid(locked) or locked.dead):
			locked = null
		var nearest := 1e9
		var nearest_z: Object = null
		for z in zeds:
			if not is_instance_valid(z) or z.dead:
				continue
			var d0 := player.global_position.distance_to(z.global_position)
			if d0 < nearest:
				nearest = d0
				nearest_z = z
		if locked == null or (nearest_z != null and locked != null
				and nearest + 4.0 < player.global_position.distance_to(locked.global_position)):
			locked = nearest_z
		var target: Object = locked
		var best := 1e9
		if target != null:
			best = player.global_position.distance_to(target.global_position)
		var crowd := 0
		for z in zeds:
			if is_instance_valid(z) and not z.dead and player.global_position.distance_to(z.global_position) < 14.0:
				crowd += 1
		# --- 鼠标瞄准（注入 MouseMotion，失败则直接驱动视角） ---
		var dyaw := 0.0
		var aim_y := 1.50
		if target != null:
			# 爬行者胶囊只有 0.9m 高，真人也得压低枪口；bot 按目标体型选瞄准点
			aim_y = 0.60 if bool(target.get("crawl")) else 1.50
			var aim_at := Vector3(target.global_position.x, aim_y, target.global_position.z)
			var to: Vector3 = aim_at - player.cam.global_position
			var want_yaw := atan2(-to.x, -to.z)
			var hor := sqrt(to.x * to.x + to.z * to.z)
			var want_pitch := atan2(to.y, hor)
			dyaw = wrapf(want_yaw - player.yaw, -PI, PI)
			var dp := clampf(want_pitch - player.pitch, -1.4, 1.4)
			if not manual_look:
				var y0: float = player.yaw
				var mm := InputEventMouseMotion.new()
				mm.relative = Vector2(-dyaw / 0.0021, -dp / 0.0021) * 0.55
				mm.position = Vector2(800, 450)
				player._unhandled_input(mm)
				if absf(player.yaw - y0) < 0.00001 and absf(dyaw) > 0.01:
					manual_look = true
					events.append("%.1fs mouse motion injection unavailable -> direct look" % el)
			if manual_look:
				player.yaw += dyaw * 0.55
				player.pitch = clampf(player.pitch + dp * 0.55, -1.42, 1.42)
		# --- 开火：对准且目标在有效射程内才按住左键 ---
		var want_fire := target != null and absf(dyaw) < 0.65 and best < 45.0
		if want_fire != firing:
			_live_mouse(MOUSE_BUTTON_LEFT, want_fire)
			firing = want_fire
		# --- 移动策略：第一局保守后退，第二局激进突进 ---
		var aggressive := live_round == 2
		set_key.call(KEY_W, aggressive and best > 9.0)
		set_key.call(KEY_S, not aggressive and best < 6.0)
		set_key.call(KEY_A, not aggressive and fmod(el, 6.0) < 2.0)
		set_key.call(KEY_D, aggressive and fmod(el, 5.0) < 1.6)
		set_key.call(KEY_SHIFT, aggressive and best > 14.0)
		# --- 换弹 / 切枪 / ZED-TIME / 手电 ---
		var wcur: Dictionary = player.WEAPONS[player.cur]
		if float(wcur["reload"]) > 0.0 and player.ammo[player.cur] <= 3 and not player.reloading \
				and el - last_reload > 1.0 and player.reserve[player.cur] > 0:
			_live_key(KEY_R, true)
			_live_key(KEY_R, false)
			last_reload = el
			events.append("%.1fs reload (ammo %d)" % [el, player.ammo[player.cur]])
		if aggressive:
			var beat := int(el / 9.0)
			if beat > switch_done and beat > 0:
				switch_done = beat
				var slot := 1 + (beat % 2)
				_live_key(KEY_1 + slot, true)
				_live_key(KEY_1 + slot, false)
				events.append("%.1fs switch weapon %d" % [el, slot + 1])
		if zt_charge >= 100.0 and zt_active <= 0.0 and alive_zeds() >= 2 and zt_cooldown <= 0.0:
			_live_key(KEY_E, true)
			_live_key(KEY_E, false)
			events.append("%.1fs ZED-TIME" % el)
			await _live_shot("%s/shot_%02d_zt.png" % [dir, shot_i])
			frames.append("shot_%02d_zt.png" % shot_i)
			shot_i += 1
		# --- 遥测 ---
		min_hp = minf(min_hp, player.hp)
		peak_zeds = maxi(peak_zeds, alive_zeds())
		if el - last_telem >= 0.5:
			last_telem = el
			var line := "%.1f w%d hp%.0f ar%.0f am%d/%d k%d hs%d combo%d dosh%d q%d alive%d fps%d pos(%.1f,%.1f) near%.1f zt%.1f look%s" % [
				el, wave, player.hp, player.armor, player.ammo[player.cur], player.reserve[player.cur],
				kills, headshots, combo, dosh, queue.size(), alive_zeds(), Engine.get_frames_per_second(),
				player.global_position.x, player.global_position.z, best,
				zt_active, "manual" if manual_look else "input"] + " crowd%d wpn%d zch%.0f dmgx%.2f" % [
				crowd, player.cur, zt_charge, damage_mul]
			var dq := PhysicsRayQueryParameters3D.create(player.cam.global_position,
				player.cam.global_position + (-player.cam.global_transform.basis.z) * 100.0, 28)
			dq.collide_with_bodies = true
			dq.collide_with_areas = true
			var dr := get_world_3d().direct_space_state.intersect_ray(dq)
			var dcol: Object = dr.get("collider")
			var ray_pos: Vector3 = dr["position"] if dr.has("position") else Vector3.ZERO
			var ray_layer: int = int(dcol.get("collision_layer")) if dcol is CollisionObject3D else -1
			line += " ray=" + ("none" if dcol == null else
				"%s/l%d/@%.1f" % [dcol.get_class(), ray_layer,
					player.cam.global_position.distance_to(ray_pos)])
			var dotv := -1.0
			if target != null:
				var av: Vector3 = (Vector3(target.global_position.x, aim_y,
					target.global_position.z) - player.cam.global_position).normalized()
				dotv = av.dot(-player.cam.global_transform.basis.z)
			line += " dot=%.3f yaw=%.2f pit=%.2f" % [dotv, player.yaw, player.pitch]
			if target != null:
				var tpt: Vector3 = Vector3(target.global_position.x, aim_y, target.global_position.z)
				var tq := PhysicsRayQueryParameters3D.create(player.cam.global_position, tpt, 28)
				tq.collide_with_bodies = true
				tq.collide_with_areas = true
				var tr := get_world_3d().direct_space_state.intersect_ray(tq)
				var tc: Object = tr.get("collider")
				line += " tgt_ray=" + ("none" if tc == null else tc.get_class()) \
					+ " tgt_l=" + str(int(target.get("collision_layer"))) \
					+ " tgt_y=%.2f" % target.global_position.y \
					+ " kind=" + str(target.get("kind")) \
					+ " crawl=" + str(target.get("crawl"))
			print("RAYDIAG ", line)
			if log != null:
				log.store_line("TELEM " + line)
				log.flush()
			if player.global_position.distance_to(last_pos) < 0.02:
				stuck_t += 0.5
			else:
				stuck_t = 0.0
			last_pos = player.global_position
		if el >= next_shot:
			var p := "%s/shot_%02d.png" % [dir, shot_i]
			await _live_shot(p)
			frames.append("shot_%02d.png" % shot_i)
			shot_i += 1
			next_shot = el + 6.0
	for code in held:
		if held[code]:
			_live_key(code, false)
	if firing:
		_live_mouse(MOUSE_BUTTON_LEFT, false)
	await get_tree().process_frame
	await _live_shot("%s/shot_%02d_end.png" % [dir, shot_i])
	frames.append("shot_%02d_end.png" % shot_i)
	shot_i += 1
	print("LIVEPLAY SUMMARY round=", live_round, " elapsed=", "%.1f" % (float(Time.get_ticks_msec() - start_ms) / 1000.0),
		" wave=", wave, " kills=", kills, " headshots=", headshots, " dosh=", dosh,
		" hp=", "%.0f" % player.hp, " minhp=", "%.0f" % min_hp, " armor=", "%.0f" % player.armor,
		" peak_zeds=", peak_zeds, " stuck=", "%.1f" % stuck_t,
		" game_over=", game_over_flag, " supply_open=", supply_open,
		" damage_mul=", "%.2f" % damage_mul, " grade=", grade(), " frames=", frames.size())
	for e in events:
		print("LIVEPLAY EVENT ", e)
		if log != null:
			log.store_line("EVENT " + e)
	if log != null:
		log.close()
	await _shutdown()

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
	check.call("ui passthrough during play", _all_ui_passthrough())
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
	check.call("3 allies active in play", allies.size() == 3 and ally_panels.size() == 3)
	# 队友真的会自己找目标开枪，而不只是站在场上当摆设
	var a0 = allies[0]
	a0.global_position = z.global_position + Vector3(1.4, 0, 0)
	a0.fire_cd = 0.0
	a0.react_t = 0.0
	for i in range(36):
		await get_tree().physics_frame
	check.call("ally autonomously engages", a0.shots > 0)
	# 把队友硬塞到准星前 1m，验证编队逻辑会把他推回侧后方，不糊住视野
	var fwd0 := Vector3(-sin(player.yaw), 0, -cos(player.yaw))
	a0.global_position = player.global_position + fwd0 * 1.0
	for i in range(40):
		await get_tree().physics_frame
	var rel0: Vector3 = a0.global_position - player.global_position
	rel0.y = 0.0
	check.call("allies stay behind the crosshair", rel0.dot(fwd0) < 0.5 and rel0.length() > 2.0)
	# Zed 打中队友时扣的是队友血，不是玩家血
	var ph: float = player.hp
	var ah: float = a0.hp
	hurt_player(9.0, z.global_position, a0)
	check.call("zed damage routed to ally", a0.hp < ah and player.hp == ph)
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
	# 上面 6 发 + 队友压制可能已经把目标打死，先补一只活 Zed 验证 SCAN 有真实目标
	var zt_target = Zed.new()
	zt_target.position = z.global_position + Vector3(2.5, 0, -1.0)
	add_child(zt_target)
	zt_target.setup("clot", self, player)
	zeds.append(zt_target)
	_end_zed_time()
	zt_cooldown = 0.0
	zt_charge = 100.0
	try_zed_time()
	check.call("zed-time from combat", Engine.time_scale < 1.0)
	check.call("zt squad abilities in play", zt_abilities_active and zt_target.marked
		and zt_ability_label.text.contains("SCAN"))
	_end_zed_time()
	_show_menu("pause")
	check.call("pause freezes game", not running and menu_layer.visible and menu_mode == "pause")
	_resume()
	check.call("resume restores game", running and not menu_layer.visible)
	check.call("hard separation helper", z.flat_dist() >= 1.20 or z.dead)
	# 制作人循环：精英波 / 三选一补给 / 方位与连杀反馈 / 评级
	var elite := _wave_list(5)
	var scrakes := 0
	for k in elite:
		if k == "scrake":
			scrakes += 1
	check.call("elite wave adds heavies", scrakes >= 2)
	_show_supply()
	check.call("supply panel opens", supply_open and supply_layer.visible)
	var dm0 := damage_mul
	_choose_supply(0)
	check.call("supply upgrades damage", not supply_open and damage_mul > dm0
		and trader_timer > 0.0 and zt_damage_mul() > 1.0)
	_show_supply()
	var ar0: float = player.armor
	_choose_supply(1)
	check.call("supply upgrades armor", player.armor > ar0)
	_show_supply()
	_choose_supply(2)
	check.call("supply refills kit", player.ammo[0] == 20 and zt_charge > 0.0)
	# 波间经济闭环：DOSH 要能花掉，且补给不能把攒到 150 的装甲洗回 75
	_show_supply()
	player.armor = 150.0
	player.ammo[0] = 2
	dosh = FIELD_COST + 80
	_buy_field_supply()
	check.call("field supply spends dosh", supply_bought and dosh == 80
		and player.ammo[0] == 20 and player.armor >= 150.0)
	var d1 := dosh
	_buy_field_supply()
	check.call("field supply once per wave", dosh == d1
		and supply_tip.text.contains("已完成"))
	_show_supply()
	dosh = 40
	_buy_field_supply()
	check.call("field supply needs dosh", not supply_bought and dosh == 40
		and supply_tip.text.contains("不足"))
	_show_supply()
	player.armor = 150.0
	_choose_supply(2)
	check.call("field kit keeps armor", player.armor >= 150.0)
	# 高压弹递减并封顶，10 波后不会叠成碾压
	for i in range(8):
		_show_supply()
		_choose_supply(0)
	check.call("damage growth capped", damage_mul <= 1.30 and damage_mul >= 1.0)
	on_player_hurt(player.global_position + Vector3(4, 0, 0))
	check.call("damage direction hint", dmg_dir_label.text != "" and dmg_dir_t > 0.0)
	on_zed_killed(z, false)
	on_zed_killed(z, false)
	check.call("kill chain counter", combo >= 2)
	check.call("grade is a letter", ["S", "A", "B", "C"].has(grade()))
	game_over()
	check.call("game over shows result", menu_mode == "over" and not running)
	check.call("restart callable", has_method("restart"))
	print("PLAYTEST RESULT ok=", r[0], " fail=", r[1])
	await _shutdown()

# ---- 本轮 4 个反馈（朝向 / 队友 / 资源）的复用型检查 ----
func _all_char_models_exist() -> bool:
	for id in ["Zombie_Male", "Zombie_Female", "Soldier_Male",
			"Soldier_Female", "BlueSoldier_Male"]:
		if not ResourceLoader.exists("res://assets/characters/%s.glb" % id):
			return false
	return true

func _all_char_textures_exist() -> bool:
	for id in ["brown_mud", "denim_fabric", "brown_leather"]:
		for ch in ["diff", "nor_gl", "arm"]:
			if not ResourceLoader.exists("res://assets/textures/%s_%s.jpg" % [id, ch]):
				return false
	return true

func _zed_has_pbr(z) -> bool:
	for m in z.char_meshes:
		var mat := m.get_surface_override_material(0) as StandardMaterial3D
		if mat != null and mat.albedo_texture != null and mat.normal_texture != null \
				and mat.roughness_texture != null:
			return true
	return false

func _zed_multicolor(z) -> bool:
	var seen := {}
	for surfaces in z.base_mats:
		for m in surfaces:
			if m != null:
				seen[m] = true
	return seen.size() >= 3

func _art_models_ok() -> bool:
	for id in ["street_lamp_01", "metal_tool_chest", "WetFloorSign_01", "trashbag"]:
		if not ResourceLoader.exists("res://assets/models/%s/%s.gltf" % [id, id]):
			return false
	return true

func _art_textures_ok() -> bool:
	for id in ["asphalt_03", "metal_grate_rusty"]:
		for ch in ["diff", "nor_gl", "arm"]:
			if not ResourceLoader.exists("res://assets/textures/%s_%s.jpg" % [id, ch]):
				return false
	return true

func _viewmodel_tinted() -> bool:
	for m in player.gun_models[0].find_children("*", "MeshInstance3D", true, false):
		var mi := m as MeshInstance3D
		if mi.mesh == null:
			continue
		var mat := mi.get_surface_override_material(0)
		if mat is StandardMaterial3D:
			var c: Color = (mat as StandardMaterial3D).albedo_color
			if (c.r + c.g + c.b) / 3.0 < 0.55:
				return true
	return false

func _zed_overrides_ok(z) -> bool:
	if z.char_meshes.is_empty() or z.base_mats.size() != z.char_meshes.size():
		return false
	for i in range(z.char_meshes.size()):
		var m := z.char_meshes[i] as MeshInstance3D
		if m.mesh == null or m.material_override != null:
			return false
		for si in range(m.mesh.get_surface_count()):
			if m.get_surface_override_material(si) == null:
				return false
	return true

func _allies_have_models() -> bool:
	for a in allies:
		if a.char_model == null:
			return false
	return not allies.is_empty()

func _allies_have_anim() -> bool:
	for a in allies:
		if a.anim == null or a.cur_clip == "":
			return false
	return not allies.is_empty()

func _all_alive_marked() -> bool:
	var n := 0
	for z in zeds:
		if is_instance_valid(z) and not z.dead:
			n += 1
			if not z.marked:
				return false
	return n > 0

func _squad_refill_ok() -> bool:
	var a = allies[0]
	a.hp = 1.0
	a.down = true
	refill_squad()
	return not a.down and a.hp == float(a.def["hp"])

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
	# 回归护栏：HUD/菜单/补给的任何 Control 都不许拦截真实鼠标输入
	check.call("ui passthrough for mouse", _all_ui_passthrough())
	check.call("poly haven model loaded", _place("Barrel_01", Vector3(0, -50, 0), 0, 1) != null)
	check.call("poly haven hdri sky", env.background_mode == Environment.BG_SKY
		and (sky.sky_material as PanoramaSkyMaterial).panorama != null)
	check.call("pbr arm channels", ground_mat.roughness_texture != null
		and ground_mat.ao_texture != null and ground_mat.metallic_texture != null)
	check.call("fonts loaded", font != null and font_body != null)
	# 美术资源与调色的回归护栏
	check.call("2k hdri in use", (sky.sky_material as PanoramaSkyMaterial).panorama != null
		and (sky.sky_material as PanoramaSkyMaterial).panorama.get_width() >= 2048)
	check.call("art-pass models present", _art_models_ok())
	check.call("art-pass textures present", _art_textures_ok())
	check.call("viewmodel cool tint", _viewmodel_tinted())
	check.call("menu built", menu_layer != null and menu_title != null)
	check.call("supply ui built", supply_layer != null and supply_cards.size() == 3
		and not supply_layer.visible)
	check.call("cc0 weapon models", player.gun_models.size() == 3
		and player.gun_models[0].get_child_count() > 0)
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
	check.call("cc0 character model", z.char_model != null and z.char_meshes.size() > 0)
	check.call("zed skeletal animation", z.anim != null and z.cur_clip != "")
	check.call("zed glowing eyes", z.eye_l != null and z.eye_r != null)
	# 本轮用户反馈的 4 个问题的回归护栏：朝向 / 队友 / 美术资源
	check.call("zed faces player (180 root yaw)", absf(z.root_vis.rotation.y - PI) < 0.001)
	check.call("zed character pbr overlay", _zed_has_pbr(z))
	# material_override 写 null 会让 Vulkan renderer 每帧刷 "Parameter material is null"
	check.call("zed material overrides never null", _zed_overrides_ok(z)
		and z.base_mats.size() == z.char_meshes.size() and z.corpse_mat != null)
	check.call("zed keeps modular surface colors", _zed_multicolor(z))
	check.call("5 modular cc0 character models", _all_char_models_exist())
	check.call("17-clip skeleton", z.anim != null and z.anim.get_animation_list().size() >= 16)
	check.call("3 pbr character texture sets", _all_char_textures_exist())
	check.call("3 ai allies", allies.size() == 3)
	check.call("3 squad hud panels", ally_panels.size() == 3)
	check.call("ally cc0 models", _allies_have_models())
	check.call("ally animation players", _allies_have_anim())
	check.call("ally faces same convention", absf(allies[0].root_vis.rotation.y - PI) < 0.001)
	check.call("ally skull hp bars", allies[0].hp_bar != null and allies[0].hp_bg != null)
	check.call("ally low dps", allies[0].def["dmg"] < 12.0 and allies[0].def["acc"] < 0.7)
	check.call("squad draws zed aggro", nearest_victim(allies[0].global_position) == allies[0])
	check.call("squad refill", _squad_refill_ok())
	var before: float = z.hp
	z.hit(20.0, false, z.global_position + Vector3(0, 1, 0))
	check.call("zed takes damage", z.hp < before)
	z.hit(9999.0, true, z.global_position + Vector3(0, 1, 0))
	check.call("zed dies", z.dead)
	check.call("corpse uses dark material", z.char_meshes.size() > 0
		and z.char_meshes[0].get_surface_override_material(0) == z.corpse_mat
		and not z.marked and z.flash == 0.0)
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
	check.call("grade is a letter", ["S", "A", "B", "C"].has(grade()))
	check.call("damage direction label", dmg_dir_label != null)
	# 与网页版的差距补齐：8 类 Zed / BOSS / 护甲 / ZED-TIME 三职业能力
	check.call("8 zed classes", Zed.DEFS.size() == 8)
	check.call("boss in final wave", _wave_list(WAVE_MAX).has("hans"))
	check.call("armor and dodge zeds", bool(Zed.DEFS["rioter"]["armor"])
		and bool(Zed.DEFS["slasher"]["dodge"]))
	var arm = Zed.new()
	arm.position = Vector3(0, -50, 0)
	add_child(arm)
	arm.setup("rioter", self, player)
	zeds.append(arm)
	var ahp: float = arm.hp
	arm.hit(100.0, false, arm.global_position)
	check.call("armor cuts body damage", arm.hp > ahp - 100.0)
	arm.hit(100.0, true, arm.global_position)
	check.call("headshot bypasses armor", arm.hp < ahp - 140.0)
	check.call("boss hud label", boss_label != null)
	check.call("zt ability label", zt_ability_label != null)
	zt_charge = 100.0
	zt_cooldown = 0.0
	try_zed_time()
	check.call("zt squad abilities active", zt_abilities_active
		and zt_ability_label.text.contains("TRIAGE"))
	check.call("scan marks zeds", _boss_zed() == null and _all_alive_marked())
	check.call("bulwark and triage heal", player.armor > 0.0 and fx.size() > 0)
	_end_zed_time()
	check.call("zt abilities cleared", not zt_abilities_active and not _all_alive_marked())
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
