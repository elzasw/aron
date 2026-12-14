import "react";

declare module "react" {
  // an augmentation repeats React's type parameter, used or not
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface HTMLAttributes<T> {
    /**
     * React 18 does not know the attribute, and warns about `inert={true}`:
     * written as "" it is present, left out it is absent.
     */
    inert?: "";
  }
}
