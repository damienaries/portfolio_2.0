import {
	BufferAttribute,
	BufferGeometry,
	Float32BufferAttribute,
	Mesh,
	MeshStandardMaterial,
	Object3D,
	Vector3,
} from 'three';

type LeafProfile = {
	facesPerLeaf: number;
	length: number;
	width: number;
	lift: number;
};

const profiles = new Map<string, LeafProfile>([
	['Plants_AloeBlueGreen', { facesPerLeaf: 12, length: 0.8, width: 0.3, lift: 0.42 }],
	['Plants_LavenderFoliage', { facesPerLeaf: 22, length: 0.75, width: 0.19, lift: 0.28 }],
	['Plants_Rosemary', { facesPerLeaf: 22, length: 0.68, width: 0.13, lift: 0.32 }],
	['Vegetation_Grass_SageGreen', { facesPerLeaf: 18, length: 0.9, width: 0.1, lift: 0.24 }],
	['Landscape_Oak', { facesPerLeaf: 14, length: 0.5, width: 0.42, lift: 0.35 }],
	[
		'Vegetation_Eucalyptus_LeafPattern',
		{ facesPerLeaf: 28, length: 0.57, width: 0.31, lift: 0.28 },
	],
	['Landscape_Pine', { facesPerLeaf: 26, length: 0.67, width: 0.14, lift: 0.28 }],
	['Landscape_Palm', { facesPerLeaf: 13, length: 0.65, width: 0.15, lift: 0.2 }],
	['Plants_PricklyPear', { facesPerLeaf: 20, length: 0.54, width: 0.48, lift: 0.26 }],
]);

function addLeafDetail(geometry: BufferGeometry, profile: LeafProfile) {
	const index = geometry.getIndex();
	const position = geometry.getAttribute('position');
	const normal = geometry.getAttribute('normal');
	const uv = geometry.getAttribute('uv');
	if (
		!index ||
		!(position instanceof BufferAttribute) ||
		!(normal instanceof BufferAttribute) ||
		(uv && !(uv instanceof BufferAttribute)) ||
		Object.keys(geometry.attributes).some((name) => !['position', 'normal', 'uv'].includes(name))
	)
		return false;

	const positions = Array.from(position.array);
	const normals = Array.from(normal.array);
	const uvs = uv ? Array.from(uv.array) : undefined;
	const indices = Array.from(index.array);
	const colors = new Float32Array(
		(position.count + 4 * Math.floor(index.count / 3 / profile.facesPerLeaf)) * 3,
	);
	colors.fill(1);

	const a = new Vector3();
	const b = new Vector3();
	const c = new Vector3();
	const edgeAB = new Vector3();
	const edgeAC = new Vector3();
	const edgeBC = new Vector3();
	const tangent = new Vector3();
	const surfaceNormal = new Vector3();
	const side = new Vector3();
	const base = new Vector3();
	const tip = new Vector3();
	const left = new Vector3();
	const right = new Vector3();
	const rightNormal = new Vector3();
	const leftNormal = new Vector3();
	const ridgeNormal = new Vector3();
	const fold = new Vector3();

	// One folded leaf per group of source faces. Choose the largest face in
	// each group so the leaf grows from a blade or pad with room to support it.
	const stride = 3 * profile.facesPerLeaf;
	for (let start = 0; start + stride <= index.count; start += stride) {
		let face = start;
		let largestArea = 0;
		for (let offset = start; offset < start + stride; offset += 3) {
			a.fromBufferAttribute(position, index.getX(offset));
			b.fromBufferAttribute(position, index.getX(offset + 1));
			c.fromBufferAttribute(position, index.getX(offset + 2));
			edgeAB.subVectors(b, a);
			edgeAC.subVectors(c, a);
			const area = surfaceNormal.crossVectors(edgeAB, edgeAC).lengthSq();
			if (area > largestArea) {
				largestArea = area;
				face = offset;
			}
		}
		if (largestArea === 0) continue;

		const ia = index.getX(face);
		const ib = index.getX(face + 1);
		const ic = index.getX(face + 2);
		a.fromBufferAttribute(position, ia);
		b.fromBufferAttribute(position, ib);
		c.fromBufferAttribute(position, ic);
		edgeAB.subVectors(b, a);
		edgeAC.subVectors(c, a);
		edgeBC.subVectors(c, b);
		surfaceNormal.crossVectors(edgeAB, edgeAC).normalize();
		tangent.copy(edgeAB);
		if (edgeAC.lengthSq() > tangent.lengthSq()) tangent.copy(edgeAC);
		if (edgeBC.lengthSq() > tangent.lengthSq()) tangent.copy(edgeBC);
		tangent.normalize();
		if ((start / stride) % 2 === 0) tangent.negate();
		side.crossVectors(surfaceNormal, tangent);

		const length = Math.sqrt(Math.sqrt(largestArea)) * profile.length;
		const width = length * profile.width;
		const lift = length * profile.lift;
		base
			.copy(a)
			.add(b)
			.add(c)
			.divideScalar(3)
			.addScaledVector(surfaceNormal, -lift * 0.04);
		tip.copy(base).addScaledVector(tangent, length).addScaledVector(surfaceNormal, lift);
		fold
			.copy(base)
			.lerp(tip, 0.4)
			.addScaledVector(surfaceNormal, -lift * 0.25);
		left.copy(fold).addScaledVector(side, width);
		right.copy(fold).addScaledVector(side, -width);
		edgeAB.subVectors(right, base);
		edgeAC.subVectors(tip, base);
		edgeBC.subVectors(left, base);
		rightNormal.crossVectors(edgeAB, edgeAC).normalize();
		leftNormal.crossVectors(edgeAC, edgeBC).normalize();
		ridgeNormal.copy(rightNormal).add(leftNormal).normalize();

		const first = positions.length / 3;
		for (const [point, vertexNormal] of [
			[base, ridgeNormal],
			[right, rightNormal],
			[tip, ridgeNormal],
			[left, leftNormal],
		]) {
			positions.push(point.x, point.y, point.z);
			normals.push(vertexNormal.x, vertexNormal.y, vertexNormal.z);
			if (uv && uvs) {
				uvs.push(
					(uv.getX(ia) + uv.getX(ib) + uv.getX(ic)) / 3,
					(uv.getY(ia) + uv.getY(ib) + uv.getY(ic)) / 3,
				);
			}
		}
		colors.set([0.79, 0.84, 0.78, 0.99, 1.08, 0.94, 1.2, 1.24, 1.04, 0.83, 0.91, 0.81], first * 3);
		indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
	}

	if (positions.length === position.array.length) return false;
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
	geometry.setAttribute('color', new BufferAttribute(colors.subarray(0, positions.length), 3));
	if (uvs) geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
	geometry.setIndex(indices);
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	return true;
}

export default function detailFoliage(model: Object3D) {
	const processed = new Map<BufferGeometry, boolean>();

	model.traverse((object) => {
		if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
		const profile = profiles.get(object.material.name);
		if (!profile) return;

		// The glTF shares geometry across plant instances. Update each source once.
		const detailed = processed.get(object.geometry) ?? addLeafDetail(object.geometry, profile);
		processed.set(object.geometry, detailed);
		if (detailed) {
			object.material.vertexColors = true;
			object.material.needsUpdate = true;
		}
	});
}
