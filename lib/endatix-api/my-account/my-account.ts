import { EndatixApi } from "../endatix-api";
import type {
  ChangePasswordRequest,
  HubGuideResponse,
  UpdateHubGuideRequest,
} from "./types";

export default class MyAccount {
  constructor(private readonly endatix: EndatixApi) {}

  /**
   * Change password
   * @param request - The request body
   * @returns The response from the change password endpoint
   */
  async changePassword(request: ChangePasswordRequest) {
    return this.endatix.post<void>("/my-account/change-password", request);
  }

  /** What the Hub remembers about the signed-in person. Null (204) when this session has no record. */
  async getHubGuide() {
    return this.endatix.get<HubGuideResponse | null>("/my-account/hub-guide");
  }

  /** Changes the signed-in person's own record. A field that is left out keeps its value. */
  async updateHubGuide(request: UpdateHubGuideRequest) {
    return this.endatix.patch<void>("/my-account/hub-guide", request);
  }
}
