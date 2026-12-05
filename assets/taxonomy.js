// The two trend pages partition the observed vocabulary by the role of each term.
const atlasTaxonomy = {
  families: {
    methods: [
      { id: "multi-view", label: "Multi-view geometry", terms: ["photogrammetry", "sfm", "mvs"] },
      { id: "inverse", label: "Inverse graphics", terms: ["shading", "mllm-reconstruction"] },
      { id: "mapping", label: "Mapping & motion", terms: ["slam", "dynamic"] },
    ],
    representations: [
      { id: "observations", label: "Depth & motion", terms: ["depth", "sceneflow"] },
      { id: "surfaces", label: "Points & surfaces", terms: ["pointcloud", "mesh"] },
      { id: "volumes", label: "Grids & distance fields", terms: ["voxel", "sdf", "tsdf"] },
      { id: "rendering", label: "Radiance fields & splats", terms: ["nerf", "3dgs", "4dgs"] },
    ],
  },
  colors: {
    photogrammetry: "#456f61", sfm: "#78a28b", mvs: "#adc4aa",
    shading: "#cba58b", "mllm-reconstruction": "#a57565",
    slam: "#718da8", dynamic: "#aabfc9",
    depth: "#779ba9", sceneflow: "#b4cbd2",
    pointcloud: "#ad895f", mesh: "#d2b797",
    voxel: "#c9bbcd", sdf: "#8e829d", tsdf: "#b09bb6",
    nerf: "#aac0a2", "3dgs": "#347364", "4dgs": "#79aa95",
  },
};
for (const [view, families] of Object.entries(atlasTaxonomy.families)) {
  atlasTaxonomy[view] = families.flatMap((family) => family.terms);
}
