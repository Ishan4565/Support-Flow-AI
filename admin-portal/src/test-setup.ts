import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// jsdom has no layout, so it does not provide this.
Element.prototype.scrollIntoView = () => {};
// Nor can it show local files.
URL.createObjectURL = () => "blob:preview";
URL.revokeObjectURL = () => {};
