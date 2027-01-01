import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// jsdom cannot show local files, so it does not provide these.
URL.createObjectURL = () => "blob:preview";
URL.revokeObjectURL = () => {};
