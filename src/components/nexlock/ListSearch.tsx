import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";

interface ListSearch {
  query: string;
  setQuery: (value: string) => void;
  term: string;
}

const SearchContext = createContext<ListSearch | null>(null);

export function ListSearchProvider({ children }: { children: ReactNode }) {
  const searchString = useRouterState({ select: (state) => state.location.searchStr });
  const [query, setQuery] = useState(() => new URLSearchParams(searchString).get("search") ?? "");
  const [term, setTerm] = useState(query.trim());

  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  return <SearchContext.Provider value={{ query, setQuery, term: query.trim() ? term : "" }}>{children}</SearchContext.Provider>;
}

export function useListSearch() {
  const context = useContext(SearchContext);
  if (!context) throw new Error("List search requires ListSearchProvider");
  return context;
}
