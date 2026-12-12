import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Length, MinLength } from 'class-validator';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AccountsService } from './accounts.service';

class SignupRequestDto {
  @IsString()
  @MinLength(7)
  phone!: string;
}

class SignupVerifyDto {
  @IsString()
  @MinLength(7)
  phone!: string;

  @IsString()
  @MinLength(4)
  code!: string;

  @IsString()
  @Length(2, 120)
  fullName!: string;

  @IsOptional()
  @IsEmail()
  email?: string;
}

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;
}

class PhoneChangeRequestDto {
  @IsString()
  @MinLength(7)
  phone!: string;
}

class PhoneChangeVerifyDto {
  @IsString()
  @MinLength(7)
  phone!: string;

  @IsString()
  @MinLength(4)
  code!: string;
}

@ApiTags('accounts')
@Controller()
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Public()
  @Post('auth/register/request')
  @ApiOperation({
    summary: 'Start signup: send a code to a phone that has no account yet',
    description: 'Free delivery only: the console channel in development, e-mail when SMTP is configured.',
  })
  requestSignup(@Body() dto: SignupRequestDto) {
    return this.accounts.requestSignupCode(dto.phone);
  }

  @Public()
  @Post('auth/register/verify')
  @ApiOperation({ summary: 'Finish signup: verify the code, create the account and return tokens' })
  verifySignup(@Body() dto: SignupVerifyDto) {
    return this.accounts.verifySignup(dto);
  }

  @Get('users/me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'My profile' })
  me(@CurrentUser() user: RequestUser) {
    return this.accounts.getProfile(user.id);
  }

  @Patch('users/me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update my name or e-mail' })
  update(@CurrentUser() user: RequestUser, @Body() dto: UpdateProfileDto) {
    return this.accounts.updateProfile(user.id, dto);
  }

  @Post('users/me/phone/request')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Ask for a code on the new phone number' })
  requestPhone(@CurrentUser() user: RequestUser, @Body() dto: PhoneChangeRequestDto) {
    return this.accounts.requestPhoneChange(user.id, dto.phone);
  }

  @Post('users/me/phone/verify')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Confirm the new phone number; every existing session is revoked' })
  verifyPhone(@CurrentUser() user: RequestUser, @Body() dto: PhoneChangeVerifyDto) {
    return this.accounts.verifyPhoneChange(user.id, dto.phone, dto.code);
  }
}
