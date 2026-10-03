declare module "topojson-client" {
  import type { FeatureCollection, Geometry } from "geojson";

  interface TopologyGeometryCollection {
    type: "GeometryCollection";
    geometries: readonly unknown[];
  }

  interface PakistanTehsilTopology {
    type: "Topology";
    objects: { PAKADM3gbOpen: TopologyGeometryCollection };
    arcs: readonly unknown[];
    transform?: { scale: [number, number]; translate: [number, number] };
  }

  export function feature(
    topology: PakistanTehsilTopology,
    object: TopologyGeometryCollection,
  ): FeatureCollection<Geometry, Record<string, unknown>>;
}
