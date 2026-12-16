extends CharacterBody3D
## 一只 Zed：Quaternius CC0 骨骼动画角色 + 独立碰撞/头部区域 + 追击、攻击、受伤、倒地。
## 模型来自 CC0 "Animated Zombie Pack"（见 assets/SOURCE.txt），按体型/动画/染色区分 5 类 Zed。
## AI、命中判定、玩家硬分离与网页版已验证的规则保持不变。

const DEFS := {
	"clot":     {"hp": 74.0,  "speed": 2.10, "dmg": 9.0,  "range": 1.65, "cd": 1.15, "dosh": 12,
		"tint": Color(0.38, 0.22, 0.21), "scale": 1.00, "model": "Zombie", "clip": "ZombieWalk"},
	"crawler":  {"hp": 58.0,  "speed": 3.55, "dmg": 8.0,  "range": 1.50, "cd": 0.90, "dosh": 14,
		"tint": Color(0.44, 0.21, 0.18), "scale": 0.86, "model": "ZombieSmooth",
		"clip": "ZombieCrawl", "crawl": true},
	"gorefast": {"hp": 118.0, "speed": 3.25, "dmg": 16.0, "range": 1.80, "cd": 0.95, "dosh": 24,
		"tint": Color(0.48, 0.18, 0.16), "scale": 1.04, "model": "Zombie", "clip": "ZombieRun"},
	"bloat":    {"hp": 230.0, "speed": 1.10, "dmg": 19.0, "range": 1.95, "cd": 1.80, "dosh": 30,
		"tint": Color(0.34, 0.37, 0.24), "scale": 1.34, "model": "ZombieSmooth", "clip": "ZombieWalk"},
	"scrake":   {"hp": 520.0, "speed": 2.00, "dmg": 29.0, "range": 2.10, "cd": 1.35, "dosh": 90,
		"tint": Color(0.32, 0.34, 0.36), "scale": 1.20, "model": "Zombie", "clip": "ZombieRun"},
}

const MODEL_SCALE := 0.30   # CC0 模型原始单位较大，0.30 对应约 1.8m 人形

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
var eye_mat: StandardMaterial3D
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
	skin_mat = _mat(def["tint"], 0.94)
	skin_mat.rim_enabled = true
	skin_mat.rim = 0.28
	skin_mat.rim_tint = 0.60
	flash_mat = _mat(Color(1.0, 0.86, 0.82), 0.7)
	flash_mat.emission_enabled = true
	flash_mat.emission = Color(0.9, 0.5, 0.45)
	flash_mat.emission_energy_multiplier = 0.8
	eye_mat = StandardMaterial3D.new()
	eye_mat.albedo_color = Color(1.0, 0.22, 0.10)
	eye_mat.emission_enabled = true
	eye_mat.emission = Color(1.0, 0.13, 0.05)
	eye_mat.emission_energy_multiplier = 2.8

	var ps: PackedScene = load("res://assets/characters/%s.glb" % str(def["model"]))
	if ps != null:
		char_model = ps.instantiate() as Node3D
		root_vis.add_child(char_model)
		# CC0 模型是单 mesh 单材质、无贴图；按 Zed 类型染色并缓存 mesh 供受击白闪
		for mi in char_model.find_children("*", "MeshInstance3D", true, false):
			var m := mi as MeshInstance3D
			if m.mesh != null and m.mesh.get_surface_count() > 0:
				var src := m.mesh.surface_get_material(0) as StandardMaterial3D
				if src != null and src.albedo_texture != null:
					skin_mat.albedo_texture = src.albedo_texture
			m.material_override = skin_mat
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			char_meshes.append(m)
		for ap in char_model.find_children("*", "AnimationPlayer", true, false):
			anim = ap as AnimationPlayer
			break
	# 发光红眼挂在未缩放的实体坐标系上，保证每一类 Zed 都有可读的头部特征
	var eye_mesh := SphereMesh.new()
	eye_mesh.radius = 0.060
	eye_mesh.height = 0.12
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
		root_vis.position.y = 0.0
		if eye_l != null:
			eye_l.visible = false
			eye_r.visible = false
		if dead_t > 6.0:
			queue_free()
		return
	if player == null or main == null or not main.running:
		return
	velocity.y -= 22.0 * delta
	var to_p := player.global_position - global_position
	to_p.y = 0.0
	var d := to_p.length()
	var dir := to_p.normalized() if d > 0.001 else Vector3.ZERO
	attack_cd -= delta
	flash = maxf(0.0, flash - delta * 4.0)
	var attacking := attack_cd <= 0.0 and d < float(def["range"]) + 0.30
	if attacking:
		attack_cd = float(def["cd"]) * randf_range(0.85, 1.2)
		main.hurt_player(float(def["dmg"]), global_position)
		velocity.x = 0.0
		velocity.z = 0.0
		_play_clip("ZombieAttack")
	else:
		var sp := float(def["speed"])
		# 远距离追击加速：玩家 4.9 m/s，Zed 若始终更慢就能无限风筝，波次没有压迫感
		if d > 10.0:
			sp *= 1.35
		velocity.x = dir.x * sp
		velocity.z = dir.z * sp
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
		var target := Vector3(player.global_position.x, global_position.y, player.global_position.z)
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
	# 受击白闪（材质覆盖到单 mesh 上，恢复时换回类型染色材质）
	if char_meshes.size() > 0:
		var want: Material = flash_mat if flash > 0.05 else skin_mat
		for m in char_meshes:
			if m.material_override != want:
				m.material_override = want
	if eye_l != null:
		var pulse := 0.9 + sin(phase * 3.0) * 0.1
		eye_mat.emission_energy_multiplier = 2.8 * pulse

func hit(dmg: float, head: bool, point: Vector3) -> void:
	if dead:
		return
	hp -= dmg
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
	collision_layer = 0
	head_area.collision_layer = 0
	velocity = Vector3.ZERO
	if anim != null:
		anim.speed_scale = 0.0
	main.on_zed_killed(self, head)

func flat_dist() -> float:
	if player == null:
		return 999.0
	return Vector2(global_position.x - player.global_position.x,
		global_position.z - player.global_position.z).length()
