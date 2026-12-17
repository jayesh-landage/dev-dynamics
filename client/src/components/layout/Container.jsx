export function Container({ children, className = '', as: Component = 'div' }) {
  return (
    <Component className={`mx-auto w-full max-w-7xl px-6 lg:px-8 xl:px-10 ${className}`}>
      {children}
    </Component>
  );
}
