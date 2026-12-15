extends CharacterBody3D
## 一只 Zed：程序化低模 + 独立碰撞/头部区域 + 追击、攻击、受伤、倒地。
## 由 main.gd 通过 preload("res://scripts/zed.gd").new() 创建。
## 模型部件按「躯干 / 头 / 双臂支点 / 双腿支点」组织，动画只驱动具名支点，
## 增加细节部件不会破坏走路摆动（避免靠 parts[7] 这类下标索引）。

const DEFS := {
	"clot":     {"hp": 74.0,  "speed": 2.10, "dmg": 9.0,  "range": 1.65, "cd": 1.15, "dosh": 12,
		"skin": Color(0.64, 0.31, 0.27), "shirt": Color(0.19, 0.22, 0.19), "scale": 1.00, "hair": true},
	"crawler":  {"hp": 58.0,  "speed": 3.55, "dmg": 8.0,  "range": 1.50, "cd": 0.90, "dosh": 14,
		"skin": Color(0.60, 0.27, 0.22), "shirt": Color(0.14, 0.16, 0.14), "scale": 0.81, "crawl": true},
	"gorefast": {"hp": 118.0, "speed": 3.25, "dmg": 16.0, "range": 1.80, "cd": 0.95, "dosh": 24,
		"skin": Color(0.72, 0.20, 0.15), "shirt": Color(0.16, 0.13, 0.12), "scale": 1.04},
	"bloat":    {"hp": 230.0, "speed": 1.10, "dmg": 19.0, "range": 1.95, "cd": 1.80, "dosh": 30,
		"skin": Color(0.47, 0.50, 0.28), "shirt": Color(0.20, 0.22, 0.13), "scale": 1.28, "fat": true},
	"scrake":   {"hp": 520.0, "speed": 2.00, "dmg": 29.0, "range": 2.10, "cd": 1.35, "dosh": 90,
		"skin": Color(0.55, 0.54, 0.49), "shirt": Color(0.22, 0.23, 0.21), "scale": 1.18, "armor": true},
}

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
var shirt_mat: StandardMaterial3D
var eye_mat: StandardMaterial3D
var head_area: Area3D
var root_vis: Node3D
var arm_l: Node3D
var arm_r: Node3D
var leg_l: Node3D
var leg_r: Node3D
var head_vis: Node3D
var crawl: bool = false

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

func _mat(c: Color, rough := 0.82, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	return m

func _add_to(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3,
		rot := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mi)
	return mi

func _pivot(parent: Node3D, pos: Vector3, rot := Vector3.ZERO) -> Node3D:
	var n := Node3D.new()
	n.position = pos
	n.rotation = rot
	parent.add_child(n)
	return n

func _box_mesh(size: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = size
	return b

func _cap_mesh(radius: float, height: float) -> CapsuleMesh:
	var c := CapsuleMesh.new()
	c.radius = radius
	c.height = height
	return c

func _sph_mesh(radius: float, height: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = radius
	s.height = height
	return s

func _build_model() -> void:
	root_vis = Node3D.new()
	add_child(root_vis)
	var s: float = float(def["scale"])
	var fat: bool = bool(def.get("fat", false))
	var armored: bool = bool(def.get("armor", false))
	root_vis.scale = Vector3(s * (1.14 if fat else 1.0), s, s * (1.14 if fat else 1.0))
	skin_mat = _mat(def["skin"], 0.78)
	shirt_mat = _mat(def["shirt"], 0.92)
	var dark_mat := _mat(Color(0.09, 0.09, 0.10), 0.88)
	var bone_mat := _mat(Color(0.66, 0.60, 0.50), 0.72)
	var metal_mat := _mat(Color(0.34, 0.36, 0.38), 0.42, 0.75)
	eye_mat = StandardMaterial3D.new()
	eye_mat.albedo_color = Color(1.0, 0.22, 0.10)
	eye_mat.emission_enabled = true
	eye_mat.emission = Color(1.0, 0.13, 0.05)
	eye_mat.emission_energy_multiplier = 3.6
	var wound_mat := StandardMaterial3D.new()
	wound_mat.albedo_color = Color(0.26, 0.02, 0.02)
	wound_mat.emission_enabled = true
	wound_mat.emission = Color(0.28, 0.01, 0.01)
	wound_mat.emission_energy_multiplier = 0.55
	wound_mat.roughness = 0.55

	var body_y := 0.62 if crawl else 1.08
	var head_y := 0.80 if crawl else 1.70
	var lean := -0.95 if crawl else 0.0
	var front := -1.0   # Godot look_at 使 -Z 朝向玩家

	# ---- 躯干：衬衫、胸腔、撕裂伤口、腰带 ----
	_add_to(root_vis, _cap_mesh(0.31, 0.92), shirt_mat, Vector3(0, body_y, 0), Vector3(lean, 0, 0))
	_add_to(root_vis, _sph_mesh(0.35, 0.50), shirt_mat,
		Vector3(0, body_y + (0.0 if crawl else 0.20), 0), Vector3.ZERO, Vector3(1.0, 0.72, 0.84))
	_add_to(root_vis, _box_mesh(Vector3(0.44, 0.09, 0.42)), dark_mat, Vector3(0, 0.86 if crawl else 0.80, 0))
	if not crawl:
		# 胸口外露伤口与撕开的衣襟，斜向不对称
		_add_to(root_vis, _box_mesh(Vector3(0.19, 0.25, 0.045)), wound_mat,
			Vector3(-0.08, body_y + 0.20, front * 0.29), Vector3(0, 0, 0.28))
		_add_to(root_vis, _box_mesh(Vector3(0.10, 0.20, 0.04)), shirt_mat,
			Vector3(0.16, body_y + 0.18, front * 0.31), Vector3(0, 0, -0.35))
		_add_to(root_vis, _box_mesh(Vector3(0.055, 0.16, 0.04)), bone_mat,
			Vector3(0.02, body_y + 0.30, front * 0.32), Vector3(0, 0, 0.20))
	if armored:
		# Scrake 的肩甲 / 胸甲，让它一眼区别于普通 Clot
		_add_to(root_vis, _box_mesh(Vector3(0.72, 0.16, 0.34)), metal_mat,
			Vector3(0, body_y + 0.36, 0), Vector3.ZERO, Vector3.ONE)
		_add_to(root_vis, _box_mesh(Vector3(0.40, 0.34, 0.06)), metal_mat,
			Vector3(0, body_y + 0.12, front * 0.32))

	# ---- 头：颅骨、下颌、眉骨、发光红眼、发块、牙齿 ----
	head_vis = _pivot(root_vis, Vector3(0, head_y, (0.10 if crawl else 0.0) * front))
	_add_to(head_vis, _sph_mesh(0.225, 0.46), skin_mat, Vector3.ZERO, Vector3.ZERO, Vector3(1, 1, 0.92))
	_add_to(head_vis, _box_mesh(Vector3(0.24, 0.10, 0.16)), skin_mat,
		Vector3(0, -0.14, front * 0.12))
	_add_to(head_vis, _box_mesh(Vector3(0.26, 0.045, 0.06)), dark_mat,
		Vector3(0, 0.035, front * 0.205))
	_add_to(head_vis, _box_mesh(Vector3(0.17, 0.025, 0.03)), bone_mat,
		Vector3(0, -0.17, front * 0.205))
	var eye := _sph_mesh(0.048, 0.096)
	_add_to(head_vis, eye, eye_mat, Vector3(-0.082, 0.035, front * 0.215))
	_add_to(head_vis, eye, eye_mat, Vector3(0.082, 0.035, front * 0.215))
	if bool(def.get("hair", false)):
		_add_to(head_vis, _sph_mesh(0.23, 0.20), dark_mat,
			Vector3(0, 0.15, 0.02), Vector3.ZERO, Vector3(1.0, 0.72, 1.0))
	head_vis.rotation.z = randf_range(-0.09, 0.09)

	# ---- 双臂支点：上臂 + 前臂 + 手，僵尸式前伸 ----
	var arm_mesh := _cap_mesh(0.105, 0.62)
	var fore_mesh := _cap_mesh(0.085, 0.52)
	var hand_mesh := _sph_mesh(0.095, 0.17)
	for side in [-1.0, 1.0]:
		var p := _pivot(root_vis, Vector3(0.40 * side, body_y + (0.02 if crawl else 0.30), 0),
			Vector3(0.82 if not crawl else -0.35, 0, 0.18 * side))
		_add_to(p, arm_mesh, skin_mat, Vector3(0, -0.30, 0))
		_add_to(p, _box_mesh(Vector3(0.22, 0.16, 0.22)), shirt_mat, Vector3(0, -0.03, 0))
		_add_to(p, fore_mesh, skin_mat, Vector3(0, -0.76, -0.04), Vector3(-0.30, 0, 0))
		_add_to(p, hand_mesh, skin_mat, Vector3(0, -1.00, -0.10), Vector3.ZERO, Vector3(1, 1.2, 0.8))
		if side < 0.0:
			arm_l = p
		else:
			arm_r = p

	# ---- 双腿支点：裤腿 + 靴 ----
	if not crawl:
		var thigh := _cap_mesh(0.13, 0.62)
		for side in [-1.0, 1.0]:
			var p := _pivot(root_vis, Vector3(0.17 * side, 0.78, 0), Vector3(0, 0, 0.05 * side))
			_add_to(p, thigh, shirt_mat, Vector3(0, -0.32, 0))
			_add_to(p, _box_mesh(Vector3(0.20, 0.16, 0.30)), dark_mat,
				Vector3(0, -0.70, front * 0.06))
			if side < 0.0:
				leg_l = p
			else:
				leg_r = p
	else:
		# 爬行者贴地但双腿仍可见，避免「只剩上半身」
		for side in [-1.0, 1.0]:
			var p := _pivot(root_vis, Vector3(0.24 * side, 0.38, 0.20), Vector3(1.15, 0, 0.22 * side))
			_add_to(p, _cap_mesh(0.10, 0.52), shirt_mat, Vector3(0, -0.24, 0))
			if side < 0.0:
				leg_l = p
			else:
				leg_r = p

func _build_collision() -> void:
	var s: float = float(def["scale"])
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.38 * s
	cap.height = (0.95 if crawl else 1.85) * s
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
	hc.position = Vector3(0, (0.80 if crawl else 1.70) * s, (0.10 if crawl else 0.0) * s)
	head_area.add_child(hc)
	head_area.set_meta("part", "head")
	add_child(head_area)

func _physics_process(delta: float) -> void:
	if dead:
		dead_t += delta
		var k := clampf(dead_t / 0.42, 0.0, 1.0)
		# 侧倒收势：爬行者只塌下去，避免长身体旋转后插进地面
		root_vis.rotation.x = (-0.32 if crawl else -1.42) * k
		root_vis.rotation.z = (0.16 if crawl else 0.30) * k
		root_vis.position.y = 0.0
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
	else:
		var sp := float(def["speed"])
		velocity.x = dir.x * sp
		velocity.z = dir.z * sp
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
	# 具名支点驱动的走路 / 挥臂循环
	phase += delta * (6.0 if not attacking else 2.0)
	var sw := sin(phase) * (0.16 if not attacking else 0.42)
	if leg_l != null:
		leg_l.rotation.x = sw
		leg_r.rotation.x = -sw
	if arm_l != null:
		arm_l.rotation.x = (0.82 if not crawl else -0.35) - sw * 0.75
		arm_r.rotation.x = (0.82 if not crawl else -0.35) + sw * 0.75
	if head_vis != null:
		head_vis.rotation.y = sin(phase * 0.35) * 0.10
	root_vis.position.y = abs(sin(phase * 0.5)) * 0.035
	# 受击白闪
	var f := flash
	skin_mat.emission_enabled = f > 0.01
	skin_mat.emission = Color(1.0, 0.85, 0.80)
	skin_mat.emission_energy_multiplier = f * 1.6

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
	main.on_zed_killed(self, head)

func flat_dist() -> float:
	if player == null:
		return 999.0
	return Vector2(global_position.x - player.global_position.x,
		global_position.z - player.global_position.z).length()
