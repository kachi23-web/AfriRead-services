import {
  Controller,
  Post,
  Delete,
  Body,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import {
  RegisterDto,
  LoginDto,
  RefreshDto,
  GoogleAuthDto,
  OtpSendDto,
  OtpVerifyDto,
} from './dto/index.js';
import { Public } from './decorators/index.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    const tokens = await this.authService.register({
      email: dto.email,
      displayName: dto.displayName,
      password: dto.password,
      countryCode: dto.countryCode,
    });

    return tokens;
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto.email, dto.password);
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  async googleAuth(@Body() dto: GoogleAuthDto) {
    return this.authService.googleAuth(dto.idToken);
  }

  @Public()
  @Post('otp/send')
  @HttpCode(HttpStatus.OK)
  async otpSend(@Body() dto: OtpSendDto) {
    return this.authService.otpSend(dto.email);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async otpVerify(@Body() dto: OtpVerifyDto) {
    return this.authService.otpVerify(dto.email, dto.code);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Delete('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: any, @Body() dto: RefreshDto) {
    await this.authService.logout(req.user.userId, dto.refreshToken);
  }
}
