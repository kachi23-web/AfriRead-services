import { IsEmail, IsNotEmpty } from 'class-validator';

export class OtpSendDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;
}
