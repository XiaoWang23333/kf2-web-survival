extends CharacterBody3D
## 一只 Zed：Quaternius CC0 骨骼动画角色 + 独立碰撞/头部区域 + 追击、攻击、受伤、倒地。
## 模型来自 CC0 "Ultimate Animated Character Pack"（见 assets/SOURCE.txt），
## 按体型/动画/染色/护甲/闪避区分 8 类 Zed，含最终波 BOSS。
## AI、命中判定、玩家硬分离与网页版已验证的规则保持不变。

const DEFS := {
	"clot":     {"hp": 74.0,  "speed": 2.10, "dmg": 9.0,  "range": 1.65, "cd": 1.15, "dosh": 12,
		"tint": Color(0.38, 0.22, 0.21), "scale": 1.00, "model": "Zombie_Male", "clip": "Walk"},
	"crawler":  {"hp": 58.0,  "speed": 3.55, "dmg": 8.0,  "range": 1.50, "cd": 0.90, "dosh": 14,
		"tint": Color(0.44, 0.21, 0.18), "scale": 0.86, "model": "Zombie_Female",
		"clip": "Walk", "crawl": true},
	"gorefast": {"hp": 118.0, "speed": 3.25, "dmg": 16.0, "range": 1.80, "cd": 0.95, "dosh": 24,
		"tint": Color(0.48, 0.18, 0.16), "scale": 1.04, "model": "Zombie_Male", "clip": "Run"},
	"bloat":    {"hp": 230.0, "speed": 1.10, "dmg": 19.0, "range": 1.95, "cd": 1.80, "dosh": 30,
		"tint": Color(0.34, 0.37, 0.24), "scale": 1.34, "model": "Zombie_Female", "clip": "Walk"},
	"scrake":   {"hp": 520.0, "speed": 2.00, "dmg": 29.0, "range": 2.10, "cd": 1.35, "dosh": 90,
		"tint": Color(0.32, 0.34, 0.36), "scale": 1.20, "model": "Zombie_Male", "clip": "Run"},
	# 与网页版对齐的三类进阶 Zed：闪避型、护甲型、Boss
	"slasher":  {"hp": 130.0, "speed": 4.30, "dmg": 18.0, "range": 1.75, "cd": 0.80, "dosh": 34,
		"tint": Color(0.52, 0.14, 0.16), "scale": 0.96, "model": "Zombie_Female", "clip": "Run",
		"dodge": true},
	"rioter":   {"hp": 360.0, "speed": 1.55, "dmg": 24.0, "range": 1.90, "cd": 1.45, "dosh": 55,
		"tint": Color(0.24, 0.32, 0.44), "scale": 1.24, "model": "Zombie_Male", "clip": "Walk",
		"armor": true},
	"hans":     {"hp": 1850.0, "speed": 2.35, "dmg": 34.0, "range": 2.25, "cd": 1.10, "dosh": 400,
		"tint": Color(0.55, 0.16, 0.12), "scale": 1.62, "model": "Zombie_Male", "clip": "Run",
		"boss": true, "armor": true},
}

# Quaternius Ultimate Animated Characters 已是米制 1.75m 人形，无需再缩放
const MODEL_SCALE := 1.0
# 模型正面朝 +Z，而 look_at 让 -Z 指向玩家；root_vis 转 180° 才能让脸对着玩家
const FACE_YAW := PI

var kind: String = "clot"
var def: Dictionary
var main: Node3D
var player: Node3D
var hp: float = 74.0
var max_hp: float = 74.0
var dead := false
var dead_t := 0.0
var attack_cd := 0.0
var flash := 0.0
var phase := 0.0
var skin_mat: StandardMaterial3D
var flash_mat: StandardMaterial3D
var scan_mat: StandardMaterial3D
var corpse_mat: StandardMaterial3D
var eye_mat: StandardMaterial3D
# 每个 mesh 每个 surface 自己的常态分色材质。用 surface override 切换，
# 绝不用 material_override 盖掉整只角色的分色，也绝不写 null（Godot 会刷报错）。
var base_mats: Array = []
var marked := false
var head_area: Area3D
var root_vis: Node3D
var char_model: Node3D
var char_meshes: Array[MeshInstance3D] = []
var anim: AnimationPlayer
var eye_l: MeshInstance3D
var eye_r: MeshInstance3D
var crawl: bool = false
var cur_clip: String = ""

func setup(p_kind: String, p_main: Node3D, p_player: Node3D) -> void:
	kind = p_kind
	def = DEFS.get(p_kind, DEFS["clot"])
	main = p_main
	player = p_player
	crawl = bool(def.get("crawl", false))
	var hp_mul: float = 1.0 + pow(max(0.0, float(main.wave) - 1.0), 1.22) * 0.07
	max_hp = float(def["hp"]) * hp_mul
	hp = max_hp
	collision_layer = 4
	collision_mask = 1
	phase = randf() * 6.28
	_build_model()
	_build_collision()
	_play_clip(str(def["clip"]))

func _mat(c: Color, rough := 0.82, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	return m

func _build_model() -> void:
	root_vis = Node3D.new()
	add_child(root_vis)
	var s: float = float(def["scale"])
	root_vis.scale = Vector3(s, s, s) * MODEL_SCALE
	root_vis.rotation.y = FACE_YAW
	skin_mat = _mat(def["tint"], 0.94)
	skin_mat.rim_enabled = true
	skin_mat.rim = 0.28
	skin_mat.rim_tint = 0.60
	# 受击闪一下偏红的血光，不是粉白色；尸体用暗色材质，避免死后仍发光
	flash_mat = _mat(Color(0.82, 0.30, 0.24), 0.72)
	flash_mat.emission_enabled = true
	flash_mat.emission = Color(0.55, 0.08, 0.05)
	flash_mat.emission_energy_multiplier = 0.45
	corpse_mat = _mat(Color(0.20, 0.17, 0.16), 0.96)
	corpse_mat.rim_enabled = true
	corpse_mat.rim = 0.12
	corpse_mat.rim_tint = 0.30
	# ZED-TIME / REYES 的 SCAN 标记：整只 Zed 泛冷蓝轮廓光，和网页版一致
	scan_mat = _mat(Color(0.34, 0.62, 1.0), 0.55)
	scan_mat.emission_enabled = true
	scan_mat.emission = Color(0.12, 0.38, 0.95)
	scan_mat.emission_energy_multiplier = 0.85
	scan_mat.rim_enabled = true
	scan_mat.rim = 0.9
	scan_mat.rim_tint = 0.9
	eye_mat = StandardMaterial3D.new()
	eye_mat.albedo_color = Color(1.0, 0.22, 0.10)
	eye_mat.emission_enabled = true
	eye_mat.emission = Color(1.0, 0.13, 0.05)
	eye_mat.emission_energy_multiplier = 2.8

	var ps: PackedScene = load("res://assets/characters/%s.glb" % str(def["model"]))
	if ps != null:
		char_model = ps.instantiate() as Node3D
		root_vis.add_child(char_model)
		# Ultimate Animated Characters 是模块化多材质角色（皮肤/衣服/装备分色）。
		# 保留分色，再叠 Poly Haven 1k PBR（泥污/牛仔布/皮革）让表面不再是平涂塑料。
		var tex_ids: Array[String] = ["brown_mud", "denim_fabric", "brown_leather"]
		var mat_i := 0
		for mi in char_model.find_children("*", "MeshInstance3D", true, false):
			var m := mi as MeshInstance3D
			if m.mesh == null:
				continue
			var surfaces: Array[Material] = []
			for si in range(m.mesh.get_surface_count()):
				var src := m.mesh.surface_get_material(si) as StandardMaterial3D
				if src == null:
					surfaces.append(null)
					continue
				var mat := src.duplicate() as StandardMaterial3D
				# 之前冲白 52% 让 Zed 在雨夜里变成发光的粉白玩偶；保住暗色类型分色
				mat.albedo_color = src.albedo_color.lerp(Color(1, 1, 1), 0.20)
				mat.albedo_color = mat.albedo_color.lerp(
					mat.albedo_color * (def["tint"] * 2.0), 0.44)
				var base := "res://assets/textures/" + tex_ids[mat_i % tex_ids.size()] + "_"
				mat_i += 1
				var dt: Texture2D = load(base + "diff.jpg")
				if dt != null:
					mat.albedo_texture = dt
					mat.uv1_scale = Vector3(2.2, 2.2, 1.0)
				var nt: Texture2D = load(base + "nor_gl.jpg")
				if nt != null:
					mat.normal_enabled = true
					mat.normal_texture = nt
					mat.normal_scale = 0.38
				var at: Texture2D = load(base + "arm.jpg")
				if at != null:
					mat.roughness_texture = at
					mat.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_GREEN
					mat.roughness = 0.92
				# 雨夜里靠轮廓光把 Zed 从背景里拉出来，但别亮到像发光玩具
				mat.rim_enabled = true
				mat.rim = 0.34
				mat.rim_tint = 0.55
				m.set_surface_override_material(si, mat)
				surfaces.append(mat)
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			base_mats.append(surfaces)
			char_meshes.append(m)
		for ap in char_model.find_children("*", "AnimationPlayer", true, false):
			anim = ap as AnimationPlayer
			break
	# 发光红眼挂在未缩放的实体坐标系上，保证每一类 Zed 都有可读的头部特征
	var is_boss := bool(def.get("boss", false))
	var eye_mesh := SphereMesh.new()
	eye_mesh.radius = 0.060 * (1.5 if is_boss else 1.0)
	eye_mesh.height = 0.12 * (1.5 if is_boss else 1.0)
	if is_boss:
		eye_mat.emission_energy_multiplier = 4.2
		var aura := OmniLight3D.new()
		aura.light_color = Color(1.0, 0.16, 0.08)
		aura.light_energy = 2.6
		aura.omni_range = 6.0
		aura.position = Vector3(0, 1.6, 0)
		add_child(aura)
	var ey := 1.58 if not crawl else 0.72
	for side in [-1.0, 1.0]:
		var e := MeshInstance3D.new()
		e.mesh = eye_mesh
		e.material_override = eye_mat
		e.position = Vector3(0.085 * side * s, ey * s, -0.26 * s)
		add_child(e)
		if side < 0.0:
			eye_l = e
		else:
			eye_r = e

func _play_clip(clip: String) -> void:
	if anim == null or clip == cur_clip:
		return
	if not anim.has_animation(clip):
		return
	cur_clip = clip
	var a := anim.get_animation(clip)
	a.loop_mode = Animation.LOOP_LINEAR
	anim.play(clip)
	anim.speed_scale = clampf(float(def["speed"]) / 2.3, 0.7, 1.7)

func _build_collision() -> void:
	var s: float = float(def["scale"])
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.38 * s
	cap.height = (1.05 if crawl else 1.85) * s
	cs.shape = cap
	cs.position.y = cap.height * 0.5
	add_child(cs)
	set_meta("part", "body")

	head_area = Area3D.new()
	head_area.collision_layer = 8
	head_area.collision_mask = 0
	head_area.monitoring = false
	var hc := CollisionShape3D.new()
	var hs := SphereShape3D.new()
	hs.radius = 0.27 * s
	hc.shape = hs
	hc.position = Vector3(0, (0.78 if crawl else 1.62) * s, 0)
	head_area.add_child(hc)
	head_area.set_meta("part", "head")
	add_child(head_area)

func _physics_process(delta: float) -> void:
	if dead:
		dead_t += delta
		var k := clampf(dead_t / 0.42, 0.0, 1.0)
		root_vis.rotation.x = (-0.32 if crawl else -1.42) * k
		root_vis.rotation.z = (0.16 if crawl else 0.30) * k
		if eye_l != null:
			eye_l.visible = false
			eye_r.visible = false
		# 尸体沉入地面，不再留一地发光玩偶挡视野
		root_vis.position.y = -maxf(0.0, dead_t - 1.4) * 0.24
		if dead_t > 4.2:
			queue_free()
		return
	if player == null or main == null or not main.running:
		return
	velocity.y -= 22.0 * delta
	var victim: Node3D = main.nearest_victim(global_position)
	var to_p := victim.global_position - global_position
	to_p.y = 0.0
	var d := to_p.length()
	var dir := to_p.normalized() if d > 0.001 else Vector3.ZERO
	attack_cd -= delta
	flash = maxf(0.0, flash - delta * 4.0)
	var attacking := attack_cd <= 0.0 and d < float(def["range"]) + 0.30
	if attacking:
		attack_cd = float(def["cd"]) * randf_range(0.85, 1.2)
		main.hurt_player(float(def["dmg"]), global_position, victim)
		velocity.x = 0.0
		velocity.z = 0.0
		_play_clip("Punch")
	else:
		var sp := float(def["speed"])
		# 远距离追击加速：玩家 4.9 m/s，原来的 1.35x 让慢怪永远追不上，
		# 全程 14~23m 放风筝、屏幕里空空如也。提到 1.9x 才能形成真正的 Zed 潮
		if d > 10.0:
			sp *= 1.90
		velocity.x = dir.x * sp
		velocity.z = dir.z * sp
		# Slasher 斜向折线冲刺，避免一条直线冲到准星上被白给
		if bool(def.get("dodge", false)) and d > 3.0:
			var side := Vector3(-dir.z, 0, dir.x)
			velocity += side * sin(phase * 5.2) * 2.1
		# 邻居分离：避免一群 Zed 挤在同一个障碍前叠成一坨
		var sep := Vector2.ZERO
		for o in main.zeds:
			if o == self or not is_instance_valid(o) or o.dead:
				continue
			var v := Vector2(global_position.x - o.global_position.x,
				global_position.z - o.global_position.z)
			var dd := v.length()
			var want := 0.42 * (float(def["scale"]) + float(o.def["scale"]))
			if dd > 0.001 and dd < want:
				sep += v / dd * (want - dd)
		velocity.x += clampf(sep.x, -2.0, 2.0) * 3.0
		velocity.z += clampf(sep.y, -2.0, 2.0) * 3.0
		_play_clip(str(def["clip"]))
	move_and_slide()
	if d > 0.05:
		var target := Vector3(victim.global_position.x, global_position.y, victim.global_position.z)
		look_at(target, Vector3.UP)
	# 硬分离：Zed 与相机重合时玩家打不到、Zed 却能打，网页版已修过的同类问题
	var flat := Vector2(global_position.x - player.global_position.x,
		global_position.z - player.global_position.z)
	var gap := clampf(1.02 + 0.38 * float(def["scale"]), 1.25, 1.75)
	if flat.length() < gap and flat.length() > 0.001:
		var push := flat.normalized() * gap
		global_position.x = player.global_position.x + push.x
		global_position.z = player.global_position.z + push.y
	phase += delta
	# 按 surface 在「常态分色 / 受击 / SCAN」之间切换，保留模块化角色的衣服与皮肤分色；
	# 绝不写 null（Godot 4.7 的 Vulkan renderer 会每帧刷 material_* 报错）
	var effect: Material = null
	if flash > 0.05:
		effect = flash_mat
	elif marked:
		effect = scan_mat
	for i in range(char_meshes.size()):
		var m := char_meshes[i] as MeshInstance3D
		if m.mesh == null or i >= base_mats.size():
			continue
		var surfaces: Array = base_mats[i]
		for si in range(m.mesh.get_surface_count()):
			var want: Material = effect
			if want == null and si < surfaces.size():
				want = surfaces[si] as Material
			if want == null:
				want = skin_mat
			if m.get_surface_override_material(si) != want:
				m.set_surface_override_material(si, want)
	if eye_l != null:
		var pulse := 0.9 + sin(phase * 3.0) * 0.1
		eye_mat.emission_energy_multiplier = 2.8 * pulse

func set_marked(v: bool) -> void:
	marked = v

func hit(dmg: float, head: bool, point: Vector3) -> void:
	if dead:
		return
	# 防暴/BOSS 护甲只减免躯干伤害，爆头依旧是正解（与网页版 zedMul 规则一致）
	var real := dmg
	if bool(def.get("armor", false)) and not head:
		real *= 0.52
	if bool(def.get("boss", false)):
		real *= 0.82
	# ZED-TIME 的 SCAN 标记让被点名目标额外吃伤害
	if marked:
		real *= 1.18
	hp -= real
	flash = 1.0
	main.fx_blood(point, head)
	if hp <= 0.0:
		die(head)
	else:
		velocity *= 0.25

func die(head: bool) -> void:
	if dead:
		return
	dead = true
	# 死亡瞬间清掉受击白闪 / SCAN 冷蓝，并换成暗色尸体材质：
	# 之前 flash 在 dead 分支里不衰减，尸体会永远保持粉白发光状态
	flash = 0.0
	marked = false
	for m in char_meshes:
		var mi := m as MeshInstance3D
		if mi.mesh == null:
			continue
		for si in range(mi.mesh.get_surface_count()):
			mi.set_surface_override_material(si, corpse_mat)
	collision_layer = 0
	head_area.collision_layer = 0
	velocity = Vector3.ZERO
	if anim != null and anim.has_animation("Death"):
		var da := anim.get_animation("Death")
		da.loop_mode = Animation.LOOP_NONE
		cur_clip = "Death"
		anim.play("Death")
		anim.speed_scale = 1.0
	main.on_zed_killed(self, head)

func flat_dist() -> float:
	if player == null:
		return 999.0
	return Vector2(global_position.x - player.global_position.x,
		global_position.z - player.global_position.z).length()
