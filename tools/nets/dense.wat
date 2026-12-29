;; out[i] = bias[i] + weights[i] . x   for every row, four numbers at a time.
;; Built with wabt and pasted into js/audio/nets.js: node tools/nets/build-dense.mjs
(module
  (memory (export "mem") 1)
  (func (export "dense") (param $o i32) (param $w i32) (param $x i32) (param $b i32) (param $rows i32) (param $cols i32)
    (local $p i32) (local $n i32) (local $s v128) (local $r v128) (local $q v128) (local $v v128) (local $t f32)
    (block $done (loop $row
      (br_if $done (i32.eqz (local.get $rows)))
      (local.set $p (local.get $x)) (local.set $n (local.get $cols))
      (local.set $s (v128.const f32x4 0 0 0 0)) (local.set $r (v128.const f32x4 0 0 0 0)) (local.set $q (v128.const f32x4 0 0 0 0)) (local.set $v (v128.const f32x4 0 0 0 0))
      (block $e16 (loop $l16
        (br_if $e16 (i32.lt_s (local.get $n) (i32.const 16)))
        (local.set $s (f32x4.add (local.get $s) (f32x4.mul (v128.load (local.get $w)) (v128.load (local.get $p)))))
        (local.set $r (f32x4.add (local.get $r) (f32x4.mul (v128.load offset=16 (local.get $w)) (v128.load offset=16 (local.get $p)))))
        (local.set $q (f32x4.add (local.get $q) (f32x4.mul (v128.load offset=32 (local.get $w)) (v128.load offset=32 (local.get $p)))))
        (local.set $v (f32x4.add (local.get $v) (f32x4.mul (v128.load offset=48 (local.get $w)) (v128.load offset=48 (local.get $p)))))
        (local.set $w (i32.add (local.get $w) (i32.const 64))) (local.set $p (i32.add (local.get $p) (i32.const 64))) (local.set $n (i32.sub (local.get $n) (i32.const 16)))
        (br $l16)))
      (local.set $s (f32x4.add (f32x4.add (local.get $s) (local.get $r)) (f32x4.add (local.get $q) (local.get $v))))
      (local.set $t (f32.add (f32.add (f32x4.extract_lane 0 (local.get $s)) (f32x4.extract_lane 1 (local.get $s))) (f32.add (f32x4.extract_lane 2 (local.get $s)) (f32x4.extract_lane 3 (local.get $s)))))
      (block $e1 (loop $l1
        (br_if $e1 (i32.eqz (local.get $n)))
        (local.set $t (f32.add (local.get $t) (f32.mul (f32.load (local.get $w)) (f32.load (local.get $p)))))
        (local.set $w (i32.add (local.get $w) (i32.const 4))) (local.set $p (i32.add (local.get $p) (i32.const 4))) (local.set $n (i32.sub (local.get $n) (i32.const 1)))
        (br $l1)))
      (f32.store (local.get $o) (f32.add (local.get $t) (f32.load (local.get $b))))
      (local.set $o (i32.add (local.get $o) (i32.const 4))) (local.set $b (i32.add (local.get $b) (i32.const 4))) (local.set $rows (i32.sub (local.get $rows) (i32.const 1)))
      (br $row)))))
