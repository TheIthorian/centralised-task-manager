/** What one build puts in the cache. The build plugin writes it into the worker. */
export type PrecacheManifest = {
    /** Identifies the build, so each one gets a cache of its own. */
    version: string;
    /** The built `index.html`. */
    shell: string;
    /** Paths of the fingerprinted files the shell and its routes load. */
    assets: string[];
};
