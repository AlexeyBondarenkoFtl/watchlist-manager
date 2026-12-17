import type { Result } from "./error";
import type { MovieId } from "./movie";
import type { MovieRepository } from "./repository";

export class DeleteMovie {
  constructor(private readonly repo: MovieRepository) {}

  execute(id: MovieId): Promise<Result<void>> {
    return this.repo.remove(id);
  }
}
